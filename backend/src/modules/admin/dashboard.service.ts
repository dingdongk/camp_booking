import { z } from 'zod'
import { pool } from '../../db/pool.js'

const count = z.number().int().nonnegative()

export const dashboardResponse = z.object({
  users: count,
  campers: count,
  owners: count,
  sites: count,
  approved: count,
  bookings: count,
  pendingVerifications: count,
  openReports: count,
  flaggedReviews: count,
  draftAnnouncements: count,
  oldestVerification: z.object({ date: z.string(), site: z.string() }).nullable(),
  latestReport: z.object({ cat: z.string(), site: z.string() }).nullable(),
  chart: z.array(z.tuple([z.string(), count])),
  bookingStatus: z.array(z.object({ label: z.string(), color: z.string(), n: count, pct: count })),
  activity: z.array(z.object({ text: z.string(), when: z.string(), state: z.enum(['current', 'todo', 'done']) })),
})

const BOOKING_STATUSES = [
  ['pending', 'Pending', 'var(--warn)'],
  ['confirmed', 'Confirmed', 'var(--leaf)'],
  ['rejected', 'Rejected', 'var(--err)'],
  ['cancelled', 'Cancelled', 'var(--muted)'],
  ['arrived', 'Arrived', 'var(--leaf)'],
  ['checked_in', 'Checked in', 'var(--leaf)'],
  ['completed', 'Completed', 'var(--leaf)'],
] as const

const REPORT_LABELS = {
  inactive: 'Inactive',
  overcrowding: 'Overcrowding',
  inaccurate_info: 'Inaccurate information',
  other: 'Other',
}

type Dashboard = z.infer<typeof dashboardResponse>
type DashboardRow = Omit<Dashboard, 'bookings' | 'bookingStatus' | 'latestReport'> & {
  latestReport: { cat: keyof typeof REPORT_LABELS; site: string } | null
  bookingCounts: Partial<Record<(typeof BOOKING_STATUSES)[number][0], number>>
}

export async function getAdminDashboard(): Promise<Dashboard> {
  const { rows: [row] } = await pool.query<DashboardRow>(`
    with months as (
      select generate_series(date_trunc('month', vn_today()::timestamp) - interval '5 months',
                             date_trunc('month', vn_today()::timestamp), interval '1 month') as month
    ), booking_months as (
      select date_trunc('month', created_at at time zone 'Asia/Ho_Chi_Minh') as month,
             count(*)::int as total
        from bookings
       where created_at >= ((select min(month) from months) at time zone 'Asia/Ho_Chi_Minh')
       group by 1
    ), open_reports as (
      select * from reports where status in ('pending', 'info_requested')
    ), recent_activity as (
      select 'Booking created: ' || ref as description, created_at, 'done' as state from bookings
      union all
      select 'Report opened: ' || ref, created_at, 'todo' from reports
      union all
      select 'Verification requested: ' || c.name, v.created_at, 'todo'
        from verification_requests v join campsites c on c.id = v.campsite_id
      order by created_at desc, description
      limit 8
    )
    select
      (select count(*)::int from profiles) as users,
      (select count(*)::int from profiles where role = 'camper') as campers,
      (select count(*)::int from profiles where role = 'owner') as owners,
      (select count(*)::int from campsites where listing_status = 'listed') as sites,
      (select count(*)::int from public_campsites where verification_status = 'approved') as approved,
      (select count(*)::int from verification_requests where status = 'pending') as "pendingVerifications",
      (select count(*)::int from open_reports) as "openReports",
      (select count(*)::int from reviews where is_flagged) as "flaggedReviews",
      (select count(*)::int from announcements where status = 'draft') as "draftAnnouncements",
      (select json_build_object('date', v.created_at, 'site', c.name)
         from verification_requests v join campsites c on c.id = v.campsite_id
        where v.status = 'pending' order by v.created_at, v.id limit 1) as "oldestVerification",
      (select json_build_object('cat', r.category, 'site', c.name)
         from open_reports r join campsites c on c.id = r.campsite_id
        order by r.created_at desc, r.id limit 1) as "latestReport",
      (select json_agg(json_build_array(to_char(m.month, 'Mon'), coalesce(bm.total, 0)) order by m.month)
         from months m left join booking_months bm on bm.month = m.month) as chart,
      (select coalesce(json_object_agg(status, total), '{}'::json)
         from (select status, count(*)::int as total from bookings group by status) counts) as "bookingCounts",
      (select coalesce(json_agg(json_build_object('text', description, 'when', created_at, 'state', state)
                                order by created_at desc, description), '[]'::json) from recent_activity) as activity
  `)

  const { bookingCounts, latestReport, ...dashboard } = row
  const bookings = Object.values(bookingCounts).reduce((total, n) => total + n, 0)
  return {
    ...dashboard,
    bookings,
    latestReport: latestReport && { ...latestReport, cat: REPORT_LABELS[latestReport.cat] },
    bookingStatus: BOOKING_STATUSES.map(([status, label, color]) => {
      const n = bookingCounts[status] ?? 0
      return { label, color, n, pct: bookings === 0 ? 0 : Math.round((n / bookings) * 100) }
    }),
  }
}
