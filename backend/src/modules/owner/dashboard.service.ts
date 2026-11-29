import { pool } from '../../db/pool.js'
import { SELECT, toBookingView, type BookingRow } from './bookings.service.js'

type SiteRow = {
  id: string
  name: string
  province: string
  listing_status: 'draft' | 'listed' | 'hidden'
  is_active: boolean
  max_capacity: number
  ver: string
  rating: number
  nrev: number
  booked_week: number
  closed_dates: number
  cap_week_open: number
}

// Next 7 nights (today..+6), same per-day capacity logic as buildMonthCalendar() in campsites.service.ts:
// a day with no campsite_day_inventory row follows the campsite's own max_capacity; a closed day
// never holds bookings (DB constraint), so it is excluded from both sides of the occupancy ratio (BR-CAP-01).
const SITES_SQL = `
  with days as (select generate_series(vn_today(), vn_today() + 6, interval '1 day')::date as day)
  select c.id, c.name, c.province, c.listing_status, c.is_active, c.max_capacity,
         coalesce(v.status::text, 'none') as ver,
         coalesce(r.avg_rating, 0)::float as rating,
         coalesce(r.review_count, 0)::int as nrev,
         coalesce(occ.booked_week, 0)::int as booked_week,
         coalesce(occ.closed_dates, 0)::int as closed_dates,
         coalesce(occ.cap_week_open, 0)::int as cap_week_open
    from campsites c
    left join lateral (
      select vr.status from verification_requests vr where vr.campsite_id = c.id order by vr.created_at desc limit 1
    ) v on true
    left join campsite_rating_stats r on r.campsite_id = c.id
    left join lateral (
      select sum(coalesce(i.booked, 0)) as booked_week,
             sum(case when coalesce(i.is_closed, false) then 1 else 0 end) as closed_dates,
             sum(case when not coalesce(i.is_closed, false) then coalesce(i.capacity, c.max_capacity) else 0 end) as cap_week_open
        from days d
        left join campsite_day_inventory i on i.campsite_id = c.id and i.day = d.day
    ) occ on true
   where c.owner_id = $1
   order by c.created_at
`

// Sequential, not Promise.all: the Supabase pooler caps session-mode connections (15 total,
// shared with every other request in flight) and this is already the widest fan-out of queries
// in the codebase — running them one at a time keeps this endpoint from starving everyone else.
export async function getDashboard(ownerId: string) {
  const sitesRes = await pool.query<SiteRow>(SITES_SQL, [ownerId])
  const bizRes = await pool.query<{ business_name: string | null; full_name: string }>(
    `select op.business_name, p.full_name
       from profiles p left join owner_profiles op on op.user_id = p.id
      where p.id = $1`,
    [ownerId],
  )
  const pendingRes = await pool.query<BookingRow>(
    `${SELECT} where c.owner_id = $1 and b.status = 'pending' order by b.created_at desc`,
    [ownerId],
  )
  const confirmedRes = await pool.query<{ count: number; guests: number }>(
    `select count(*)::int as count, coalesce(sum(b.guests), 0)::int as guests
       from bookings b join campsites c on c.id = b.campsite_id
      where c.owner_id = $1 and b.status in ('confirmed', 'arrived', 'checked_in')`,
    [ownerId],
  )
  const arrivalsRes = await pool.query<BookingRow>(
    `${SELECT}
      where c.owner_id = $1 and b.status in ('confirmed', 'arrived')
        and b.check_in >= vn_today() and b.check_in <= vn_today() + 14
      order by b.check_in`,
    [ownerId],
  )
  const chartRes = await pool.query<{ label: string; n: number }>(
    `select to_char(month, 'Mon') as label, count::int as n
       from (
         select date_trunc('month', m)::date as month
           from generate_series(vn_today() - interval '5 months', vn_today(), interval '1 month') m
       ) months
       left join lateral (
         select count(*) as count from bookings b join campsites c on c.id = b.campsite_id
          where c.owner_id = $1 and b.status = 'completed'
            and date_trunc('month', b.check_out) = months.month
       ) agg on true
      order by months.month`,
    [ownerId],
  )
  const activityRes = await pool.query<BookingRow>(
    `${SELECT} where c.owner_id = $1 order by b.created_at desc limit 8`,
    [ownerId],
  )
  const dueRes = await pool.query<{ due: boolean }>(
    'select exists(select 1 from campsites_due_activity_confirmation where owner_id = $1) as due',
    [ownerId],
  )

  const pendingIds = pendingRes.rows.map((r) => r.id)
  const placesById = new Map<string, number>()
  if (pendingIds.length) {
    const { rows } = await pool.query<{ id: string; places_left: number }>(
      `select b.id,
              (select min(coalesce(i.capacity, c.max_capacity) - coalesce(i.booked, 0))
                 from generate_series(b.check_in, b.check_out - interval '1 day', interval '1 day') d
                 left join campsite_day_inventory i on i.campsite_id = c.id and i.day = d::date
              ) as places_left
         from bookings b join campsites c on c.id = b.campsite_id
        where b.id = any($1)`,
      [pendingIds],
    )
    for (const r of rows) placesById.set(r.id, Number(r.places_left))
  }

  const bookedWeek = sitesRes.rows.reduce((sum, r) => sum + Number(r.booked_week), 0)
  const capWeekOpen = sitesRes.rows.reduce((sum, r) => sum + Number(r.cap_week_open), 0)

  return {
    sites: sitesRes.rows.map((r) => ({
      id: r.id,
      name: r.name,
      active: r.is_active,
      listing: r.listing_status,
      ver: r.ver,
      cap: r.max_capacity,
      prov: r.province,
      bookedWeek: Number(r.booked_week),
      closedDates: Number(r.closed_dates),
      rating: r.rating,
      nrev: r.nrev,
    })),
    pending: pendingRes.rows.map((r) => ({ ...toBookingView(r), placesLeft: placesById.get(r.id) ?? 0 })),
    confirmedCount: confirmedRes.rows[0].count,
    guestsExpected: confirmedRes.rows[0].guests,
    occupancyPct: capWeekOpen > 0 ? Math.round((bookedWeek / capWeekOpen) * 100) : 0,
    arrivals: arrivalsRes.rows.map(toBookingView),
    chart: chartRes.rows.map((r) => [r.label, Number(r.n)] as [string, number]),
    activity: activityRes.rows.map(toBookingView),
    businessName: bizRes.rows[0]?.business_name || bizRes.rows[0]?.full_name || '',
    confirmationDue: dueRes.rows[0].due,
  }
}
