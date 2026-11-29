import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { reserve } from '../src/modules/bookings/capacity.js'

// The whole team shares this database and it has no seed data (see database/README.md), so this
// file creates its own throwaway accounts/campsite below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER_A = `owner-bookings-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `owner-bookings-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `owner-bookings-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
let camperId = ''
let campsiteId = ''

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_A, password: PASSWORD, fullName: 'Owner A', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_B, password: PASSWORD, fullName: 'Owner B', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_CAMPER, password: PASSWORD, fullName: 'Camper', role: 'camper' })
  const loginA = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: PASSWORD })
  const loginB = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_B, password: PASSWORD })
  const loginCamper = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_CAMPER, password: PASSWORD })
  tokenA = loginA.body.accessToken
  tokenB = loginB.body.accessToken
  tokenCamper = loginCamper.body.accessToken
  camperId = (await request(app).get('/api/v1/me').set('Authorization', `Bearer ${tokenCamper}`)).body.id

  const created = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`).send({
    name: 'Booking Test Campsite',
    province: 'Lam Dong (Da Lat)',
    address: '1 Test Street',
    latitude: 11.95,
    longitude: 108.44,
    category: 'forest_mountain',
    description: 'A quiet forest campsite.',
    basePriceVnd: 300000,
    maxCapacity: 20,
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
    for (const email of [EMAIL_OWNER_A, EMAIL_OWNER_B, EMAIL_CAMPER]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

async function vnDay(offset: number): Promise<string> {
  return (await pool.query('select (vn_today() + $1::int)::text d', [offset])).rows[0].d as string
}

/** No booking-creation API exists yet (CAM-01, out of scope) — mirrors the fixture pattern already
 * used in owner-campsites.test.ts / owner-availability.test.ts. */
async function createPendingBooking(checkInOffset: number, checkOutOffset: number, guests = 2) {
  const checkIn = await vnDay(checkInOffset)
  const checkOut = await vnDay(checkOutOffset)
  const client = await pool.connect()
  let bookingId: string
  try {
    await client.query('begin')
    await reserve(client, campsiteId, checkIn, checkOut, guests)
    const { rows } = await client.query<{ id: string }>(
      `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status, contact_name, contact_phone, contact_email)
       values ($1, $2, $3, $4, $5, 600000, 'pending', 'Test Camper', '0900000000', 'owner-bookings-test@vietcamp.test')
       returning id`,
      [campsiteId, camperId, checkIn, checkOut, guests],
    )
    bookingId = rows[0].id
    await client.query('commit')
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
  return { bookingId, checkIn, checkOut }
}

describe.skipIf(!ready)('GET /api/v1/owner/bookings', () => {
  test('lists a booking with real BookingView fields, filters by status', async () => {
    const { bookingId } = await createPendingBooking(170, 172)

    const res = await request(app).get('/api/v1/owner/bookings?status=pending').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    const mine = res.body.find((b: { id: string }) => b.id === bookingId)
    expect(mine).toMatchObject({
      status: 'pending',
      guests: 2,
      nights: 2,
      total: 600000,
      camper: { name: 'Test Camper', phone: '0900000000' },
      site: { id: campsiteId, name: 'Booking Test Campsite' },
      actions: { cancel: true, checkin: false, complete: false },
    })

    const confirmedOnly = await request(app).get('/api/v1/owner/bookings?status=confirmed').set('Authorization', `Bearer ${tokenA}`)
    expect(confirmedOnly.body.find((b: { id: string }) => b.id === bookingId)).toBeUndefined()
  })

  test('owner B sees none of owner A bookings', async () => {
    const res = await request(app).get('/api/v1/owner/bookings').set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })

  test('a camper cannot reach owner booking endpoints -> 403', async () => {
    const res = await request(app).get('/api/v1/owner/bookings').set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })
})

describe.skipIf(!ready)('GET /api/v1/owner/bookings/:id', () => {
  test('returns detail with placesLeft and a timeline', async () => {
    const { bookingId } = await createPendingBooking(175, 177)
    const res = await request(app).get(`/api/v1/owner/bookings/${bookingId}`).set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.booking).toMatchObject({ id: bookingId, status: 'pending' })
    expect(typeof res.body.placesLeft).toBe('number')
    expect(res.body.timeline[0]).toMatchObject({ title: 'Request sent', state: 'done' })
  })

  test('owner B cannot view owner A booking -> 404', async () => {
    const { bookingId } = await createPendingBooking(178, 180)
    const res = await request(app).get(`/api/v1/owner/bookings/${bookingId}`).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })
})

describe.skipIf(!ready)('booking status actions', () => {
  test('accept -> confirmed, then accepting again -> 409', async () => {
    const { bookingId } = await createPendingBooking(190, 192)
    const ok = await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    expect(ok.status).toBe(200)
    const { rows } = await pool.query('select status from bookings where id = $1', [bookingId])
    expect(rows[0].status).toBe('confirmed')

    const again = await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    expect(again.status).toBe(409)
  })

  test('reject without a reason -> 400; with a reason -> 200 and capacity is released', async () => {
    const { bookingId, checkIn } = await createPendingBooking(195, 197)

    const noReason = await request(app).post(`/api/v1/owner/bookings/${bookingId}/reject`).set('Authorization', `Bearer ${tokenA}`).send({})
    expect(noReason.status).toBe(400)

    const rejected = await request(app)
      .post(`/api/v1/owner/bookings/${bookingId}/reject`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Fully booked that week' })
    expect(rejected.status).toBe(200)

    const { rows } = await pool.query('select booked from campsite_day_inventory where campsite_id = $1 and day = $2', [campsiteId, checkIn])
    expect(rows[0].booked).toBe(0)
  })

  test('check-in before the arrival day -> 409 not_arrival_day; on the arrival day -> 200', async () => {
    const future = await createPendingBooking(200, 202)
    await request(app).post(`/api/v1/owner/bookings/${future.bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    const early = await request(app).post(`/api/v1/owner/bookings/${future.bookingId}/check-in`).set('Authorization', `Bearer ${tokenA}`)
    expect(early.status).toBe(409)
    expect(early.body.error).toBe('not_arrival_day')

    const today = await createPendingBooking(0, 2)
    await request(app).post(`/api/v1/owner/bookings/${today.bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    const onTime = await request(app).post(`/api/v1/owner/bookings/${today.bookingId}/check-in`).set('Authorization', `Bearer ${tokenA}`)
    expect(onTime.status).toBe(200)
  }, 15000)

  test('cancel a confirmed booking releases capacity', async () => {
    const { bookingId, checkIn } = await createPendingBooking(210, 212)
    await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    const cancelled = await request(app)
      .post(`/api/v1/owner/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Owner closed for maintenance' })
    expect(cancelled.status).toBe(200)

    const { rows } = await pool.query('select booked from campsite_day_inventory where campsite_id = $1 and day = $2', [campsiteId, checkIn])
    expect(rows[0].booked).toBe(0)
  })

  test('owner B cannot act on owner A bookings -> 404', async () => {
    const { bookingId } = await createPendingBooking(220, 222)
    const res = await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })

  test('accept and reject fired concurrently on the same pending booking: exactly one succeeds', async () => {
    const { bookingId } = await createPendingBooking(230, 232)
    const [a, b] = await Promise.all([
      request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`),
      request(app)
        .post(`/api/v1/owner/bookings/${bookingId}/reject`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Race test' }),
    ])
    const statuses = [a.status, b.status].sort()
    expect(statuses).toEqual([200, 409])
  })
})

describe.skipIf(!ready)('GET /api/v1/owner/checkin', () => {
  test('groups a future accepted booking into arrivals, with check-in not yet allowed', async () => {
    const { bookingId, checkIn } = await createPendingBooking(240, 242)
    await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)

    const res = await request(app).get(`/api/v1/owner/checkin?date=${checkIn}`).set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.date).toBe(checkIn)
    const arrival = res.body.arrivals.find((b: { id: string }) => b.id === bookingId)
    expect(arrival).toMatchObject({ status: 'confirmed', actions: { checkin: false } })
    expect(res.body.inHouse).toEqual([])
    expect(res.body.departures).toEqual([])
  })

  test('a checked-in booking shows as in-house on a day between check-in and check-out, and as a departure on check-out day', async () => {
    const { bookingId, checkIn, checkOut } = await createPendingBooking(0, 3)
    await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)
    await request(app).post(`/api/v1/owner/bookings/${bookingId}/check-in`).set('Authorization', `Bearer ${tokenA}`)

    const midStay = await request(app).get(`/api/v1/owner/checkin?date=${checkIn}`).set('Authorization', `Bearer ${tokenA}`)
    expect(midStay.body.inHouse.find((b: { id: string }) => b.id === bookingId)).toMatchObject({ status: 'checked_in' })
    expect(midStay.body.departures).toEqual([])

    const departureDay = await request(app).get(`/api/v1/owner/checkin?date=${checkOut}`).set('Authorization', `Bearer ${tokenA}`)
    expect(departureDay.body.departures.find((b: { id: string }) => b.id === bookingId)).toMatchObject({ status: 'checked_in' })
    expect(departureDay.body.inHouse).toEqual([])
  }, 15000)

  test('without a date query param, defaults to today (vn_today)', async () => {
    const { bookingId } = await createPendingBooking(0, 2)
    await request(app).post(`/api/v1/owner/bookings/${bookingId}/accept`).set('Authorization', `Bearer ${tokenA}`)

    const res = await request(app).get('/api/v1/owner/checkin').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.arrivals.find((b: { id: string }) => b.id === bookingId)).toBeDefined()
  })

  test('owner B sees empty groups for owner A booking data', async () => {
    const { checkIn } = await createPendingBooking(245, 247)
    const res = await request(app).get(`/api/v1/owner/checkin?date=${checkIn}`).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ arrivals: [], inHouse: [], departures: [] })
  })

  test('a camper cannot reach the check-in desk -> 403', async () => {
    const res = await request(app).get('/api/v1/owner/checkin').set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })
})
