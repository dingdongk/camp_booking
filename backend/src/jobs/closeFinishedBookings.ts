import type { PoolClient } from 'pg'
import { withTransaction } from '../db/tx.js'
import { release } from '../modules/bookings/capacity.js'
import { notifyBooking } from '../modules/bookings/notifications.js'

const DAY = 24 * 60 * 60 * 1000
const VN_OFFSET = 7 * 60 * 60 * 1000

type Closed = { id: string; status: string; campsite_id: string; check_in: string; check_out: string; guests: number }

export async function closeFinishedBookings(db: PoolClient): Promise<number> {
  const steps = [
    `update bookings set status = 'completed', checked_out_at = now()
      where status = 'checked_in' and check_out < vn_today()`,
    `update bookings set status = 'cancelled', cancel_reason = 'no_show', cancelled_at = now()
      where status in ('confirmed', 'arrived') and check_out < vn_today()`,
    `update bookings set status = 'cancelled', cancel_reason = 'expired', cancelled_at = now()
      where status = 'pending' and check_in <= vn_today()`,
  ]
  let total = 0
  for (const sql of steps) {
    const { rows } = await db.query<Closed>(
      `${sql} returning id, status, campsite_id, check_in::text, check_out::text, guests`,
    )
    for (const booking of rows) {
      await release(db, booking.campsite_id, booking.check_in, booking.check_out, booking.guests)
      if (booking.status === 'completed') await notifyBooking(db, booking.id, 'completed')
    }
    total += rows.length
  }
  return total
}

export function msUntilNextRun(now = Date.now()): number {
  const vnNow = now + VN_OFFSET
  let next = Math.floor(vnNow / DAY) * DAY + 5 * 60 * 1000
  if (next <= vnNow) next += DAY
  return next - vnNow
}

async function run() {
  try {
    const n = await withTransaction(closeFinishedBookings)
    console.log(`[close-finished-bookings] closed ${n} booking(s)`)
  } catch (err) {
    console.error('[close-finished-bookings] failed', err)
  }
}

export function scheduleCloseFinishedBookings() {
  void run()
  setTimeout(() => {
    void run()
    setInterval(run, DAY)
  }, msUntilNextRun())
}
