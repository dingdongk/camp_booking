import { pool } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'
import { syncCampsiteMetadata } from '../search-index/service.js'
import type { AdminReview, AdminReviewAction } from './reviews.schemas.js'

type ReviewRow = Omit<AdminReview, 'date'> & { date: Date }

export async function listAdminReviews(): Promise<AdminReview[]> {
  const { rows } = await pool.query<ReviewRow>(`
    select r.id, c.name as "siteName", c.province as prov, p.full_name as author, p.email,
           b.ref as "bookingRef", (b.status = 'completed' and b.camper_id = r.author_id
             and b.campsite_id = r.campsite_id) as "verifiedBooking",
           r.rating, r.cleanliness as clean, r.infrastructure as infra, r.created_at as date,
           r.status, r.is_flagged as flagged, r.flag_reason as "flagReason",
           r.moderation_note as "moderationNote", r.body as text,
           to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as version
      from reviews r
      join campsites c on c.id = r.campsite_id
      join profiles p on p.id = r.author_id
      join bookings b on b.id = r.booking_id
     order by r.created_at desc, r.id desc
  `)
  return rows.map((row) => ({ ...row, date: row.date.toISOString() }))
}

const CHANGES = {
  hide: { fields: "status = 'hidden'", condition: "status = 'visible'" },
  restore: { fields: "status = 'visible'", condition: "status = 'hidden'" },
  dismiss_flag: { fields: 'is_flagged = false, flag_reason = null', condition: 'is_flagged' },
} as const

export async function moderateReview(adminId: string, id: string, input: AdminReviewAction) {
  const change = CHANGES[input.action]
  const { rows, rowCount } = await pool.query<{ campsite_id: string }>(`
    update reviews
       set moderated_by = $2, moderation_note = coalesce($3::text, moderation_note), ${change.fields}
     where id = $1 and updated_at = $4::timestamptz and ${change.condition}
     returning campsite_id
  `, [id, adminId, input.note ?? null, input.version])
  if (rowCount) {
    syncCampsiteMetadata(rows[0]!.campsite_id)
    return
  }

  const result = await pool.query('select 1 from reviews where id = $1', [id])
  if (!result.rowCount) throw httpError(404, 'not_found', 'Review not found.')
  throw httpError(409, 'review_changed', 'This review has already changed. Refresh and try again.')
}
