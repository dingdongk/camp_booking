import type { Queryable } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'
import { nightsBetween } from './rules.js'

// Per-day capacity check inside the caller's transaction (planning/detailed-architecture.html: Booking Service).
// The database guards the result with check (booked <= capacity).

/** Takes `guests` places for every night in [checkIn, checkOut). Throws 409 when any night is full or closed. */
export async function reserve(db: Queryable, campsiteId: string, checkIn: string, checkOut: string, guests: number) {
  const nights = nightsBetween(checkIn, checkOut)
  await db.query(
    `insert into campsite_day_inventory (campsite_id, day, capacity)
     select c.id, d::date, c.max_capacity
       from campsites c, generate_series($2::date, $3::date - 1, interval '1 day') d
      where c.id = $1
     on conflict (campsite_id, day) do nothing`,
    [campsiteId, checkIn, checkOut],
  )
  // Lock the nights in date order so two overlapping bookings wait for each other instead of deadlocking.
  await db.query(
    `select 1 from campsite_day_inventory
      where campsite_id = $1 and day >= $2 and day < $3 order by day for update`,
    [campsiteId, checkIn, checkOut],
  )
  const { rowCount } = await db.query(
    `update campsite_day_inventory set booked = booked + $4
      where campsite_id = $1 and day >= $2 and day < $3 and not is_closed and booked + $4 <= capacity`,
    [campsiteId, checkIn, checkOut, guests],
  )
  if (rowCount !== nights) {
    throw httpError(409, 'not_enough_places', 'Not enough places left for the dates you picked.')
  }
}

/** Gives back the places of a booking that no longer holds capacity. */
export async function release(db: Queryable, campsiteId: string, checkIn: string, checkOut: string, guests: number) {
  await db.query(
    `update campsite_day_inventory set booked = booked - $4
      where campsite_id = $1 and day >= $2 and day < $3`,
    [campsiteId, checkIn, checkOut, guests],
  )
}
