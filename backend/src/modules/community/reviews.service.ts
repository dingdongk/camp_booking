import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { listMyBookings } from '../camper/bookings.service.js'
import { syncCampsiteMetadata } from '../search-index/service.js'

const REVIEW_WRITE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const REVIEW_EDIT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

type ReviewInput = {
  rating: number
  cleanliness: number
  infrastructure: number
  body: string
}

export async function listMyReviews(camperId: string) {
  const [reviewRows, bookings] = await Promise.all([
    asUser(camperId, (client) =>
      client.query<{
        id: string
        booking_id: string
        campsite_id: string
        author_id: string
        rating: number
        cleanliness: number
        infrastructure: number
        body: string
        status: string
        is_flagged: boolean
        date: string
        site_name: string
        site_addr: string
        booking_ref: string
      }>(
        `select r.id, r.booking_id, r.campsite_id, r.author_id, r.rating, r.cleanliness,
                r.infrastructure, r.body, r.status, r.is_flagged,
                r.created_at::date::text as date,
                c.name as site_name, c.address as site_addr, b.ref as booking_ref
           from reviews r
           join bookings b on b.id = r.booking_id
           join campsites c on c.id = r.campsite_id
          where r.author_id = $1 and r.status <> 'deleted'
          order by r.created_at desc`,
        [camperId],
      ),
    ),
    listMyBookings(camperId),
  ])

  const reviews = reviewRows.rows.map((r) => ({
    id: r.id,
    bookingId: r.booking_id,
    siteId: r.campsite_id,
    userId: r.author_id,
    rating: r.rating,
    clean: r.cleanliness,
    infra: r.infrastructure,
    date: r.date,
    status: r.status,
    flagged: r.is_flagged,
    text: r.body,
    siteName: r.site_name,
    siteAddr: r.site_addr,
    bookingRef: r.booking_ref,
  }))

  const awaiting = bookings.filter((b) => b.status === 'completed' && !b.reviewed)

  return { reviews, awaiting }
}

export async function createReview(camperId: string, input: ReviewInput & { bookingId: string }) {
  return asUser(camperId, async (client) => {
    const { rows } = await client.query<{ campsite_id: string; status: string; checked_out_at: Date | null }>(
      `select campsite_id, status, checked_out_at from bookings where id = $1 and camper_id = $2`,
      [input.bookingId, camperId],
    )
    const booking = rows[0]
    if (!booking) throw httpError(404, 'not_found', 'Booking not found.')
    if (booking.status !== 'completed' || !booking.checked_out_at) {
      throw httpError(409, 'not_completed', 'This stay is not completed yet.')
    }
    if (Date.now() - booking.checked_out_at.getTime() > REVIEW_WRITE_WINDOW_MS) {
      throw httpError(409, 'review_window_expired', 'Reviews can only be written within 30 days of your stay.')
    }

    const { rows: inserted } = await client.query<{ id: string }>(
      `insert into reviews (booking_id, campsite_id, author_id, rating, cleanliness, infrastructure, body)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id`,
      [input.bookingId, booking.campsite_id, camperId, input.rating, input.cleanliness, input.infrastructure, input.body],
    )
    syncCampsiteMetadata(booking.campsite_id)
    return { id: inserted[0]!.id }
  })
}

export async function updateReview(camperId: string, reviewId: string, input: ReviewInput) {
  return asUser(camperId, async (client) => {
    const { rows } = await client.query<{ campsite_id: string; created_at: Date }>(
      `select campsite_id, created_at from reviews where id = $1 and author_id = $2 and status <> 'deleted'`,
      [reviewId, camperId],
    )
    const review = rows[0]
    if (!review) throw httpError(404, 'not_found', 'Review not found.')
    if (Date.now() - review.created_at.getTime() > REVIEW_EDIT_WINDOW_MS) {
      throw httpError(409, 'edit_window_expired', 'Reviews can only be edited within 30 days of posting.')
    }

    await client.query(
      `update reviews set rating = $1, cleanliness = $2, infrastructure = $3, body = $4 where id = $5`,
      [input.rating, input.cleanliness, input.infrastructure, input.body, reviewId],
    )
    syncCampsiteMetadata(review.campsite_id)
    return { ok: true }
  })
}

export async function deleteReview(camperId: string, reviewId: string) {
  return asUser(camperId, async (client) => {
    const result = await client.query<{ campsite_id: string }>(
      `update reviews set status = 'deleted' where id = $1 and author_id = $2 and status <> 'deleted' returning campsite_id`,
      [reviewId, camperId],
    )
    if (result.rowCount === 0) throw httpError(404, 'not_found', 'Review not found.')
    syncCampsiteMetadata(result.rows[0]!.campsite_id)
    return { ok: true }
  })
}
