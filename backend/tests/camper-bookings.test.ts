import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'

const dbUp = env.DATABASE_URL
  ? await pool.query('select 1').then(() => true, () => false)
  : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const OWNER_EMAIL = `camper-booking-owner-${stamp}@vietcamp.test`
const CAMPER_EMAIL = `camper-booking-camper-${stamp}@vietcamp.test`
const SITE_NAME = `Camper Booking Test ${stamp}`

const admin = ready
  ? createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
  : null

let ownerId = ''
let camperId = ''
let campsiteId = ''
let accessToken = ''
let checkIn = ''
let checkOut = ''
let closedCheckIn = ''
let closedCheckOut = ''

if (ready) {
  const ownerRegistration = await request(app)
    .post('/api/v1/auth/register')
    .send({
      email: OWNER_EMAIL,
      password: PASSWORD,
      fullName: 'Camper Booking Test Owner',
      role: 'owner',
    })

  if (ownerRegistration.status !== 201) {
    throw new Error(`Owner registration failed: ${JSON.stringify(ownerRegistration.body)}`)
  }

  const camperRegistration = await request(app)
    .post('/api/v1/auth/register')
    .send({
      email: CAMPER_EMAIL,
      password: PASSWORD,
      fullName: 'Camper Booking Test Camper',
      role: 'camper',
    })

  if (camperRegistration.status !== 201) {
    throw new Error(`Camper registration failed: ${JSON.stringify(camperRegistration.body)}`)
  }

  const ownerLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: OWNER_EMAIL, password: PASSWORD })

  if (ownerLogin.status !== 200) {
    throw new Error(`Owner login failed: ${JSON.stringify(ownerLogin.body)}`)
  }

  const camperLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: CAMPER_EMAIL, password: PASSWORD })

  if (camperLogin.status !== 200) {
    throw new Error(`Camper login failed: ${JSON.stringify(camperLogin.body)}`)
  }

  accessToken = camperLogin.body.accessToken

  const ownerProfile = await pool.query(
    'select id from profiles where email = $1',
    [OWNER_EMAIL],
  )
  const camperProfile = await pool.query(
    'select id from profiles where email = $1',
    [CAMPER_EMAIL],
  )

  ownerId = ownerProfile.rows[0].id
  camperId = camperProfile.rows[0].id

  const campsite = await pool.query(
    `insert into campsites (
       owner_id, name, province, address, latitude, longitude,
       category, base_price_vnd, max_capacity, listing_status
     )
     values ($1, $2, 'Lam Dong (Da Lat)', '1 Test Street',
             11.95, 108.44, 'forest_mountain', 300000, 10, 'listed')
     returning id`,
    [ownerId, SITE_NAME],
  )

  campsiteId = campsite.rows[0].id

  const dates = await pool.query(
    `select
       (vn_today() + 30)::text as check_in,
       (vn_today() + 32)::text as check_out,
       (vn_today() + 40)::text as closed_check_in,
       (vn_today() + 42)::text as closed_check_out`,
  )

  checkIn = dates.rows[0].check_in
  checkOut = dates.rows[0].check_out
  closedCheckIn = dates.rows[0].closed_check_in
  closedCheckOut = dates.rows[0].closed_check_out
}

afterAll(async () => {
  if (ready) {
    if (campsiteId) {
      await pool.query('delete from bookings where campsite_id = $1', [campsiteId])
      await pool.query('delete from campsites where id = $1', [campsiteId])
    }

    for (const email of [OWNER_EMAIL, CAMPER_EMAIL]) {
      const { data } = await admin!.auth.admin.listUsers()
      const user = data.users.find((u) => u.email === email)
      if (user) await admin!.auth.admin.deleteUser(user.id)
    }
  }

  await pool.end()
})

describe.skipIf(!ready)('POST /api/v1/me/bookings', () => {
  test('creates a booking and reserves capacity for every night', async () => {
    const response = await request(app)
      .post('/api/v1/me/bookings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        campsiteId,
        checkIn,
        checkOut,
        guests: 2,
        contactName: ' Test Camper ',
        contactPhone: '0900000000',
        contactEmail: CAMPER_EMAIL,
        arrivalWindow: '14:00 - 17:00',
        gear: 'I bring my own tent',
        note: ' Booking transaction test ',
      })

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({
      siteId: campsiteId,
      camperId,
      from: checkIn,
      to: checkOut,
      guests: 2,
      status: 'pending',
      nights: 2,
      total: 600000,
      site: { name: SITE_NAME },
      arrival: '14:00 - 17:00',
      gear: 'I bring my own tent',
      note: 'Booking transaction test',
      actions: { cancel: true },
    })
    expect(response.body.id).toBeTruthy()
    expect(response.body.ref).toBeTruthy()

    const booking = await pool.query(
      'select id from bookings where id = $1 and camper_id = $2',
      [response.body.id, camperId],
    )
    expect(booking.rowCount).toBe(1)

    const inventory = await pool.query(
      `select booked
         from campsite_day_inventory
        where campsite_id = $1 and day >= $2 and day < $3
        order by day`,
      [campsiteId, checkIn, checkOut],
    )
    expect(inventory.rows).toHaveLength(2)
    expect(inventory.rows.map((row) => row.booked)).toEqual([2, 2])
  })

  test('rolls back all inventory changes when a requested night is closed', async () => {
    await pool.query(
      `insert into campsite_day_inventory (
         campsite_id, day, capacity, is_closed
       )
       values ($1, $2::date + 1, 10, true)`,
      [campsiteId, closedCheckIn],
    )

    const response = await request(app)
      .post('/api/v1/me/bookings')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        campsiteId,
        checkIn: closedCheckIn,
        checkOut: closedCheckOut,
        guests: 2,
        contactName: 'Test Camper',
        contactPhone: '0900000000',
        contactEmail: CAMPER_EMAIL,
        arrivalWindow: '14:00 - 17:00',
        gear: 'I bring my own tent',
      })

    expect(response.status).toBe(409)
    expect(response.body.error).toBe('not_enough_places')

    const booking = await pool.query(
      `select count(*)::int as count
         from bookings
        where campsite_id = $1
          and camper_id = $2
          and check_in = $3
          and check_out = $4`,
      [campsiteId, camperId, closedCheckIn, closedCheckOut],
    )
    expect(booking.rows[0].count).toBe(0)

    const inventory = await pool.query(
      `select day::text as day, booked, is_closed
         from campsite_day_inventory
        where campsite_id = $1
          and day >= $2
          and day < $3
        order by day`,
      [campsiteId, closedCheckIn, closedCheckOut],
    )

    expect(inventory.rows).toHaveLength(1)

    const expectedClosedNight = new Date(`${closedCheckIn}T00:00:00Z`)
    expectedClosedNight.setUTCDate(expectedClosedNight.getUTCDate() + 1)

    expect(inventory.rows[0]).toMatchObject({
        day: expectedClosedNight.toISOString().slice(0, 10),
        booked: 0,
        is_closed: true,
    })
  })
})
