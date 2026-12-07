import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'

const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER = `bookings-test-owner-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `bookings-test-camper-${stamp}@vietcamp.test`
const CAMPSITE_NAME = `Bookings Test Campsite ${stamp}`

let campsiteId = ''

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER, password: PASSWORD, fullName: 'Owner', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_CAMPER, password: PASSWORD, fullName: 'Camper', role: 'camper' })
  const loginOwner = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER, password: PASSWORD })

  const created = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${loginOwner.body.accessToken}`).send({
    name: CAMPSITE_NAME,
    province: 'Lam Dong (Da Lat)',
    address: '1 Test Street',
    latitude: 11.95,
    longitude: 108.44,
    category: 'forest_mountain',
    description: 'A quiet forest campsite.',
    basePriceVnd: 300000,
    maxCapacity: 2,
    listingStatus: 'listed',
  })
  campsiteId = created.body.id
}

afterAll(async () => {
  if (ready && campsiteId) {
    await pool.query('delete from bookings where campsite_id = $1', [campsiteId])
    await pool.query('delete from campsites where id = $1', [campsiteId])
  }
  if (ready) {
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    for (const email of [EMAIL_OWNER, EMAIL_CAMPER]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

async function vnDay(offset: number): Promise<string> {
  return (await pool.query('select (vn_today() + $1::int)::text d', [offset])).rows[0].d as string
}

describe.skipIf(!ready)('POST /api/v1/bookings', () => {
  test('creates a booking with no Authorization header, computes total price, and reserves capacity', async () => {
    const checkIn = await vnDay(10)
    const checkOut = await vnDay(11)

    const res = await request(app).post('/api/v1/bookings').send({
      camperEmail: EMAIL_CAMPER,
      campsiteName: CAMPSITE_NAME,
      checkIn,
      checkOut,
      guests: 2,
    })

    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ status: 'pending', campsiteId })
    expect(res.body.ref).toMatch(/^VC-/)

    const { rows } = await pool.query(
      'select total_price_vnd, contact_email, contact_name, guests from bookings where id = $1',
      [res.body.id],
    )
    expect(rows[0]).toMatchObject({ total_price_vnd: 300000, contact_email: EMAIL_CAMPER, guests: 2 })

    const { rows: inventory } = await pool.query(
      'select booked from campsite_day_inventory where campsite_id = $1 and day = $2',
      [campsiteId, checkIn],
    )
    expect(inventory[0].booked).toBe(2)
  })

  test('unknown camper email -> 404', async () => {
    const checkIn = await vnDay(20)
    const checkOut = await vnDay(21)
    const res = await request(app).post('/api/v1/bookings').send({
      camperEmail: 'no-such-camper@vietcamp.test',
      campsiteName: CAMPSITE_NAME,
      checkIn,
      checkOut,
      guests: 1,
    })
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('camper_not_found')
  })

  test('unknown campsite name -> 404', async () => {
    const checkIn = await vnDay(22)
    const checkOut = await vnDay(23)
    const res = await request(app).post('/api/v1/bookings').send({
      camperEmail: EMAIL_CAMPER,
      campsiteName: 'No Such Campsite',
      checkIn,
      checkOut,
      guests: 1,
    })
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('campsite_not_found')
  })

  test('not enough capacity -> 409', async () => {
    const checkIn = await vnDay(30)
    const checkOut = await vnDay(31)
    const res = await request(app).post('/api/v1/bookings').send({
      camperEmail: EMAIL_CAMPER,
      campsiteName: CAMPSITE_NAME,
      checkIn,
      checkOut,
      guests: 3,
    })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('not_enough_places')
  })
})
