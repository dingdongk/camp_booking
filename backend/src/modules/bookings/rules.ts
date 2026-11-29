import { httpError } from '../../utils/errors.js'

// Booking business rules (planning/business-rules.md §2.5–2.6). Pure functions, no database.

export type BookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'arrived' | 'checked_in' | 'completed'
export type Actor = { id: string; role: 'camper' | 'owner' | 'admin' } | 'system'
export type BookingFacts = { status: BookingStatus; camperId: string; ownerId: string; checkIn: string }

const DAY = 24 * 60 * 60 * 1000
const VN_OFFSET = 7 * 60 * 60 * 1000

export const HOLDS_CAPACITY: ReadonlySet<BookingStatus> = new Set(['pending', 'confirmed', 'arrived', 'checked_in'])

const NEXT: Record<BookingStatus, BookingStatus[]> = {
  pending: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['cancelled', 'arrived', 'checked_in'],
  arrived: ['checked_in', 'cancelled'],
  checked_in: ['completed'],
  rejected: [],
  cancelled: [],
  completed: [],
}

export const TIMESTAMP_COLUMN: Partial<Record<BookingStatus, string>> = {
  confirmed: 'decided_at',
  rejected: 'decided_at',
  cancelled: 'cancelled_at',
  arrived: 'arrived_at',
  checked_in: 'checked_in_at',
  completed: 'checked_out_at',
}

/** Today's date in Vietnam as YYYY-MM-DD. */
export function vnToday(now = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET).toISOString().slice(0, 10)
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY)
}

/** Price is fixed when booking: nightly price (stay option, else campsite base price) x nights, not x guests. */
export function totalPrice(pricePerNight: number, checkIn: string, checkOut: string): number {
  return pricePerNight * nightsBetween(checkIn, checkOut)
}

/** Throws 409/403 when the change is not allowed; otherwise returns nothing. */
export function assertStatusChange(b: BookingFacts, to: BookingStatus, actor: Actor, now = new Date()): void {
  const system = actor === 'system'
  const admin = !system && actor.role === 'admin'
  const isCamper = !system && actor.id === b.camperId
  const isOwner = !system && actor.id === b.ownerId

  const allowed = NEXT[b.status].includes(to) && !(b.status === 'arrived' && to === 'cancelled' && !system)
  if (!allowed) throw httpError(409, 'invalid_status_change', `This booking cannot move from ${b.status} to ${to}.`)

  const may =
    system || admin ||
    (to === 'arrived' && isCamper) ||
    (to === 'completed' && isCamper) ||
    (['confirmed', 'rejected', 'checked_in'].includes(to) && isOwner) ||
    (to === 'cancelled' && (isCamper || isOwner))
  if (!may) throw httpError(403, 'forbidden', 'You do not have permission to do this.')

  if ((to === 'arrived' || to === 'checked_in') && vnToday(now) < b.checkIn) {
    throw httpError(409, 'not_arrival_day', 'It is not the arrival day yet.')
  }

  // Campers may cancel a confirmed booking only until 24h before 00:00 (Vietnam) of the arrival day.
  if (to === 'cancelled' && b.status === 'confirmed' && isCamper && !admin) {
    const arrivalVnMidnightUtc = Date.parse(`${b.checkIn}T00:00:00Z`) - VN_OFFSET
    if (now.getTime() > arrivalVnMidnightUtc - DAY) {
      throw httpError(409, 'too_late_to_cancel', 'A confirmed booking can only be cancelled at least 24 hours before arrival.')
    }
  }
}
