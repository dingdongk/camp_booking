import type { Queryable } from '../../db/pool.js'

const messages = {
  requested: ['New booking request', 'A camper requested a stay at your campsite.'],
  confirmed: ['Booking confirmed', 'The owner accepted your booking request.'],
  rejected: ['Booking declined', 'The owner declined your booking request.'],
  camperCancelled: ['Camper cancelled a booking', 'The camper cancelled their booking.'],
  ownerCancelled: ['Owner cancelled a booking', 'The owner cancelled your booking.'],
  completed: ['Stay completed', 'Your stay is complete. You can now leave a review.'],
} as const

export type BookingNotice = keyof typeof messages

export async function notifyBooking(db: Queryable, bookingId: string, notice: BookingNotice, reason?: string) {
  const [title, message] = messages[notice]
  const toOwner = notice === 'requested' || notice === 'camperCancelled'
  const details = reason?.trim() ? `${message}\n\nReason: ${reason.trim()}` : message
  await db.query(`
    insert into notifications (user_id, type, title, body, link)
    select case when $2::boolean then c.owner_id else b.camper_id end,
           'booking_status', $3, b.ref || ' · ' || c.name || E'\\n\\n' || $4::text,
           (case when $2::boolean then '/owner/bookings/' else '/me/bookings/' end) || b.id::text
      from bookings b join campsites c on c.id = b.campsite_id
     where b.id = $1
  `, [bookingId, toOwner, title, details])
}
