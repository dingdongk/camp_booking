import { pool } from '../../db/pool.js'
import { asUser } from '../../db/tx.js'
import { notifyBooking, type BookingNotice } from '../bookings/notifications.js'
import { httpError } from '../../utils/errors.js'
import { release } from '../bookings/capacity.js'
import { HOLDS_CAPACITY, TIMESTAMP_COLUMN, assertStatusChange, nightsBetween, vnToday, type BookingStatus } from '../bookings/rules.js'

export type BookingRow = {
  id: string
  ref: string
  campsite_id: string
  camper_id: string
  check_in: string
  check_out: string
  guests: number
  total_price_vnd: number
  status: BookingStatus
  created_at: Date
  decided_at: Date | null
  arrival_window: string | null
  gear: string | null
  note: string | null
  arrived_at: Date | null
  checked_in_at: Date | null
  checked_out_at: Date | null
  rejection_reason: string | null
  cancel_reason: string | null
  site_name: string
  site_addr: string
  site_prov: string
  site_price: number
  site_cap: number
  site_ver: string
  site_rating: number
  owner_name: string
  owner_phone: string | null
  camper_name: string
  camper_phone: string
  camper_email: string
  camper_completed: number
  reviewed: boolean
}

export const SELECT = `
  select b.id, b.ref, b.campsite_id, b.camper_id, b.check_in::text as check_in, b.check_out::text as check_out,
         b.guests, b.total_price_vnd, b.status, b.created_at, b.decided_at, b.arrival_window, b.gear, b.note,
         b.arrived_at, b.checked_in_at, b.checked_out_at, b.rejection_reason, b.cancel_reason,
         b.contact_name as camper_name, b.contact_phone as camper_phone, b.contact_email as camper_email,
         c.name as site_name, c.address as site_addr, c.province as site_prov,
         c.base_price_vnd as site_price, c.max_capacity as site_cap,
         coalesce(v.status::text, 'none') as site_ver,
         coalesce(r.avg_rating, 0)::float as site_rating,
         coalesce(op.business_name, p_owner.full_name) as owner_name,
         p_owner.phone as owner_phone,
         coalesce(cs.completed_count, 0)::int as camper_completed,
         exists(select 1 from reviews rv where rv.booking_id = b.id) as reviewed
    from bookings b
    join campsites c on c.id = b.campsite_id
    join profiles p_owner on p_owner.id = c.owner_id
    left join owner_profiles op on op.user_id = c.owner_id
    left join lateral (
      select vr.status from verification_requests vr where vr.campsite_id = c.id order by vr.created_at desc limit 1
    ) v on true
    left join campsite_rating_stats r on r.campsite_id = c.id
    left join lateral (
      select count(*)::int as completed_count from bookings bb where bb.camper_id = b.camper_id and bb.status = 'completed'
    ) cs on true
`

function ownerActions(status: BookingStatus, checkIn: string) {
  return {
    cancel: status === 'pending' || status === 'confirmed',
    arrive: false,
    checkout: false,
    review: false,
    rebook: false,
    checkin: (status === 'confirmed' || status === 'arrived') && vnToday() >= checkIn,
    complete: false,
  }
}

export function toBookingView(r: BookingRow) {
  return {
    id: r.id,
    ref: r.ref,
    siteId: r.campsite_id,
    camperId: r.camper_id,
    from: r.check_in,
    to: r.check_out,
    guests: r.guests,
    status: r.status,
    created: r.created_at.toISOString().slice(0, 10),
    arrival: r.arrival_window ?? '',
    gear: r.gear ?? '',
    note: r.note ?? '',
    arrived: r.arrived_at !== null,
    checkedIn: r.checked_in_at !== null,
    checkedOut: r.checked_out_at !== null,
    reviewed: r.reviewed,
    reason: r.rejection_reason ?? r.cancel_reason ?? undefined,
    site: {
      id: r.campsite_id,
      name: r.site_name,
      addr: r.site_addr,
      prov: r.site_prov,
      hue: '#2F5D3A',
      ver: r.site_ver,
      owner: r.owner_name,
      price: r.site_price,
      cap: r.site_cap,
      rating: r.site_rating,
    },
    ownerPhone: r.owner_phone ?? '',
    camper: { id: r.camper_id, name: r.camper_name, phone: r.camper_phone, email: r.camper_email, completedStays: r.camper_completed },
    nights: nightsBetween(r.check_in, r.check_out),
    total: r.total_price_vnd,
    actions: ownerActions(r.status, r.check_in),
  }
}

export type BookingFilter = { status?: string; siteId?: string; from?: string; to?: string }

export async function listBookings(ownerId: string, filter: BookingFilter) {
  const conditions = ['c.owner_id = $1']
  const params: unknown[] = [ownerId]
  if (filter.status) {
    params.push(filter.status)
    conditions.push(`b.status = $${params.length}`)
  }
  if (filter.siteId) {
    params.push(filter.siteId)
    conditions.push(`b.campsite_id = $${params.length}`)
  }
  if (filter.from) {
    params.push(filter.from)
    conditions.push(`b.check_out > $${params.length}`)
  }
  if (filter.to) {
    params.push(filter.to)
    conditions.push(`b.check_in < $${params.length}`)
  }
  const { rows } = await pool.query<BookingRow>(`${SELECT} where ${conditions.join(' and ')} order by b.created_at desc`, params)
  return rows.map(toBookingView)
}

function buildTimeline(r: BookingRow) {
  const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')
  const steps: { title: string; note: string; state: 'done' | 'current' | 'todo' }[] = [
    { title: 'Request sent', note: fmt(r.created_at), state: 'done' },
  ]
  if (r.status === 'rejected') {
    steps.push({ title: 'Rejected', note: r.rejection_reason ?? '', state: 'done' })
    return steps
  }
  if (r.status === 'cancelled') {
    steps.push({ title: 'Cancelled', note: r.cancel_reason ?? '', state: 'done' })
    return steps
  }
  steps.push({ title: 'Confirmed by owner', note: fmt(r.decided_at), state: r.decided_at ? 'done' : 'current' })
  steps.push({
    title: 'Camper arrived',
    note: fmt(r.arrived_at),
    state: r.arrived_at ? 'done' : r.decided_at ? 'current' : 'todo',
  })
  steps.push({
    title: 'Checked in',
    note: fmt(r.checked_in_at),
    state: r.checked_in_at ? 'done' : r.arrived_at || r.decided_at ? 'current' : 'todo',
  })
  steps.push({ title: 'Stay completed', note: fmt(r.checked_out_at), state: r.status === 'completed' ? 'done' : 'todo' })
  return steps
}

export async function getBookingDetail(ownerId: string, id: string) {
  const { rows } = await pool.query<BookingRow>(`${SELECT} where b.id = $1 and c.owner_id = $2`, [id, ownerId])
  const row = rows[0]
  if (!row) throw httpError(404, 'not_found', 'Booking not found.')

  const { rows: todayRows } = await pool.query<{ left: number }>(
    `select case when coalesce(i.is_closed, false) then 0
                 else greatest(coalesce(i.capacity, c.max_capacity) - coalesce(i.booked, 0), 0) end as left
       from campsites c
       left join campsite_day_inventory i on i.campsite_id = c.id and i.day = vn_today()
      where c.id = $1`,
    [row.campsite_id],
  )

  return { booking: toBookingView(row), timeline: buildTimeline(row), placesLeft: todayRows[0].left }
}

async function changeStatus(ownerId: string, id: string, to: BookingStatus, reason?: string): Promise<void> {
  const notice: BookingNotice | undefined = to === 'confirmed' || to === 'rejected'
    ? to
    : to === 'cancelled' ? 'ownerCancelled' : undefined
  await asUser(ownerId, async (client) => {
    const { rows } = await client.query<{
      campsite_id: string
      status: BookingStatus
      camper_id: string
      owner_id: string
      check_in: string
      check_out: string
      guests: number
    }>(
      `select b.campsite_id, b.status, b.camper_id, c.owner_id, b.check_in::text as check_in, b.check_out::text as check_out, b.guests
         from bookings b
         join campsites c on c.id = b.campsite_id
        where b.id = $1 and c.owner_id = $2
        for update of b`,
      [id, ownerId],
    )
    const row = rows[0]
    if (!row) throw httpError(404, 'not_found', 'Booking not found.')

    assertStatusChange({ status: row.status, camperId: row.camper_id, ownerId: row.owner_id, checkIn: row.check_in }, to, {
      id: ownerId,
      role: 'owner',
    })

    if (to === 'rejected') {
      await client.query('update bookings set status = $2, decided_at = now(), rejection_reason = $3 where id = $1', [id, to, reason])
    } else if (to === 'cancelled') {
      await client.query(
        'update bookings set status = $2, cancelled_at = now(), cancelled_by = $3, cancel_reason = $4 where id = $1',
        [id, to, ownerId, reason],
      )
    } else {
      const column = TIMESTAMP_COLUMN[to]
      await client.query(`update bookings set status = $2, ${column} = now() where id = $1`, [id, to])
    }

    if (HOLDS_CAPACITY.has(row.status) && !HOLDS_CAPACITY.has(to)) {
      await release(client, row.campsite_id, row.check_in, row.check_out, row.guests)
    }
  }, notice ? (client) => notifyBooking(client, id, notice, reason) : undefined)
}

export async function getCheckinDesk(ownerId: string, date?: string) {
  const day = date ?? vnToday()
  const { rows } = await pool.query<BookingRow>(
    `${SELECT}
      where c.owner_id = $1
        and ((b.check_in = $2 and b.status in ('confirmed', 'arrived'))
          or (b.status = 'checked_in' and b.check_in <= $2 and b.check_out > $2)
          or (b.check_out = $2))
      order by b.check_in`,
    [ownerId, day],
  )
  return {
    date: day,
    arrivals: rows.filter((r) => r.check_in === day && (r.status === 'confirmed' || r.status === 'arrived')).map(toBookingView),
    inHouse: rows.filter((r) => r.status === 'checked_in' && r.check_in <= day && r.check_out > day).map(toBookingView),
    departures: rows.filter((r) => r.check_out === day).map(toBookingView),
  }
}

export const acceptBooking = (ownerId: string, id: string) => changeStatus(ownerId, id, 'confirmed')
export const rejectBooking = (ownerId: string, id: string, reason: string) => changeStatus(ownerId, id, 'rejected', reason)
export const checkInBooking = (ownerId: string, id: string) => changeStatus(ownerId, id, 'checked_in')
export const cancelBooking = (ownerId: string, id: string, reason: string) => changeStatus(ownerId, id, 'cancelled', reason)
