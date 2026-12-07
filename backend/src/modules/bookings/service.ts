import type { z } from 'zod'
import { pool } from '../../db/pool.js'
import { withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { reserve } from './capacity.js'
import { totalPrice } from './rules.js'
import type { createBookingBody } from './schemas.js'

type CreateBookingInput = z.infer<typeof createBookingBody>

export async function createTestBooking(body: CreateBookingInput) {
  const { rows: campers } = await pool.query<{ id: string; full_name: string; email: string; phone: string | null }>(
    `select id, full_name, email, phone from profiles where email = $1 and role = 'camper'`,
    [body.camperEmail],
  )
  const camper = campers[0]
  if (!camper) throw httpError(404, 'camper_not_found', 'No camper account found for that email.')

  const { rows: campsites } = await pool.query<{ id: string; base_price_vnd: number }>(
    `select id, base_price_vnd from campsites where name ilike $1`,
    [body.campsiteName],
  )
  if (campsites.length === 0) throw httpError(404, 'campsite_not_found', 'No campsite found with that name.')
  if (campsites.length > 1) {
    throw httpError(
      400,
      'ambiguous_campsite_name',
      `Multiple campsites match "${body.campsiteName}": ${campsites.map((c) => c.id).join(', ')}`,
    )
  }
  const campsite = campsites[0]

  const totalPriceVnd = totalPrice(campsite.base_price_vnd, body.checkIn, body.checkOut)

  return withTransaction(async (client) => {
    await reserve(client, campsite.id, body.checkIn, body.checkOut, body.guests)
    const { rows } = await client.query<{ id: string; ref: string; status: string }>(
      `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, contact_name, contact_phone, contact_email)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, ref, status`,
      [
        campsite.id,
        camper.id,
        body.checkIn,
        body.checkOut,
        body.guests,
        totalPriceVnd,
        camper.full_name,
        body.contactPhone ?? camper.phone ?? '0000000000',
        camper.email,
      ],
    )
    return { ...rows[0], campsiteId: campsite.id, camperId: camper.id }
  })
}
