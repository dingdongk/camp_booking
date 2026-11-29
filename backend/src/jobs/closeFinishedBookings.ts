import type { PoolClient } from 'pg'
import { withTransaction } from '../db/tx.js'
import { release } from '../modules/bookings/capacity.js'

const DAY = 24 * 60 * 60 * 1000
const VN_OFFSET = 7 * 60 * 60 * 1000

type Closed = { campsite_id: string; check_in: string; check_out: string; guests: number }

// Daily, as "system" (business-rules.md BR-BK-12):
//   stay over + checked in            -> completed (camper can review)
//   stay over + never arrived         -> cancelled, reason no_show
//   arrival day reached, not decided  -> cancelled, reason expired
// Every closed booking gives its places back. Must run inside a transaction.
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
      `${sql} returning campsite_id, check_in::text, check_out::text, guests`,
    )
    for (const b of rows) await release(db, b.campsite_id, b.check_in, b.check_out, b.guests)
    total += rows.length
  }
  return total
}

// Milliseconds until the next 00:05 in Vietnam (UTC+7, no daylight saving).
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
    // TODO(SHR-12): notify campers once the notifications module (wp12) exists.
  } catch (err) {
    console.error('[close-finished-bookings] failed', err)
  }
}

// ponytail: in-process timer, fine for one backend instance; use Cloud Scheduler if we scale out.
export function scheduleCloseFinishedBookings() {
  void run()
  setTimeout(() => {
    void run()
    setInterval(run, DAY)
  }, msUntilNextRun())
}
