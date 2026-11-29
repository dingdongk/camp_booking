import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { release, reserve } from '../src/modules/bookings/capacity.js'

const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER_A = `dash-owner-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `dash-owner-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `dash-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
let camperId = ''
let campsiteId = ''
let pendingId = ''
let confirmedId = ''

async function vnDay(offset: number): Promise<string> {
  return (await pool.query('select (vn_today() + $1::int)::text d', [offset])).rows[0].d as string
}

async function createBooking(
  checkInOffset: number,
  checkOutOffset: number,
  guests: number,
  status: string,
  flags: { decided?: boolean; arrived?: boolean; checkedIn?: boolean; checkedOut?: boolean } = {},
): Promise<string> {
  const checkIn = await vnDay(checkInOffset)
  const checkOut = await vnDay(checkOutOffset)
  const client = await pool.connect()
  try {
    await client.query('begin')
    await reserve(client, campsiteId, checkIn, checkOut, guests)
    const { rows } = await client.query<{ id: string }>(
      `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status,
                             contact_name, contact_phone, contact_email, decided_at, arrived_at, checked_in_at, checked_out_at)
       values ($1, $2, $3, $4, $5, 300000, $6, 'Dash Camper', '0900000000', 'dash-test@vietcamp.test', $7, $8, $9, $10)
       returning id`,
      [
        campsiteId,
        camperId,
        checkIn,
        checkOut,
        guests,
        status,
        flags.decided ? checkIn : null,
        flags.arrived ? checkIn : null,
        flags.checkedIn ? checkIn : null,
        flags.checkedOut ? checkOut : null,
      ],
    )
    await client.query('commit')
    return rows[0].id
  } catch (err) {
    await client.query('rollback')
    throw err
  } finally {
    client.release()
  }
}

// A 'completed' booking no longer holds capacity in real code (closeFinishedBookings/changeStatus
// always release() when leaving a capacity-holding status) — do the same here so this fixture
// doesn't leave campsite_day_inventory.booked out of sync with any other test's global checks.
async function releaseCompleted(checkInOffset: number, checkOutOffset: number, guests: number) {
  const checkIn = await vnDay(checkInOffset)
  const checkOut = await vnDay(checkOutOffset)
  await release(pool, campsiteId, checkIn, checkOut, guests)
}

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_A, password: PASSWORD, fullName: 'Dash Owner A', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_B, password: PASSWORD, fullName: 'Dash Owner B', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_CAMPER, password: PASSWORD, fullName: 'Dash Camper', role: 'camper' })
  const loginA = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: PASSWORD })
  const loginB = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_B, password: PASSWORD })
  const loginCamper = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_CAMPER, password: PASSWORD })
  tokenA = loginA.body.accessToken
  tokenB = loginB.body.accessToken
  tokenCamper = loginCamper.body.accessToken
  camperId = loginCamper.body.user.id

  await pool.query('update owner_profiles set business_name = $2 where user_id = $1', [loginA.body.user.id, 'Pine Hill Test Camping'])

  const created = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`).send({
    name: 'Dashboard Test Campsite',
    province: 'Lam Dong (Da Lat)',
    address: '1 Test Street',
    latitude: 11.95,
    longitude: 108.44,
    category: 'forest_mountain',
    description: 'A quiet forest campsite.',
    basePriceVnd: 300000,
    maxCapacity: 4,
    listingStatus: 'listed',
  })
  campsiteId = created.body.id

  pendingId = await createBooking(5, 7, 2, 'pending')
  confirmedId = await createBooking(2, 3, 3, 'confirmed', { decided: true })
  await createBooking(0, 1, 1, 'checked_in', { decided: true, arrived: true, checkedIn: true })
  await createBooking(-15, -14, 1, 'completed', { decided: true, arrived: true, checkedIn: true, checkedOut: true })
  await releaseCompleted(-15, -14, 1)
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

describe.skipIf(!ready)('GET /api/v1/owner/dashboard', () => {
  test('a camper cannot reach the owner dashboard -> 403', async () => {
    const res = await request(app).get('/api/v1/owner/dashboard').set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })

  test('owner B (no campsites) sees all-empty/zero data', async () => {
    const res = await request(app).get('/api/v1/owner/dashboard').set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      sites: [],
      pending: [],
      confirmedCount: 0,
      guestsExpected: 0,
      occupancyPct: 0,
      arrivals: [],
      confirmationDue: false,
    })
  })

  test('owner A sees real numbers matching the seeded bookings', async () => {
    const res = await request(app).get('/api/v1/owner/dashboard').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    const d = res.body

    expect(d.businessName).toBe('Pine Hill Test Camping')
    expect(d.confirmationDue).toBe(true) // active_confirmed_at is null right after creation

    expect(d.sites).toHaveLength(1)
    expect(d.sites[0]).toMatchObject({ id: campsiteId, name: 'Dashboard Test Campsite', cap: 4, bookedWeek: 8, closedDates: 0 })

    // 7-day window (today..+6), cap 4/night = 28 total; booked guest-nights: day0=1 (checked_in) +
    // day2=3 (confirmed) + day5=2 + day6=2 (pending) = 8 -> 8/28 = 28.57% -> rounds to 29.
    expect(d.occupancyPct).toBe(29)

    expect(d.confirmedCount).toBe(2) // confirmed + checked_in
    expect(d.guestsExpected).toBe(4) // 3 + 1

    expect(d.pending).toHaveLength(1)
    expect(d.pending[0]).toMatchObject({ id: pendingId, guests: 2, placesLeft: 2 })

    expect(d.arrivals).toHaveLength(1) // only the 'confirmed' one is within [today, +14] and not yet checked in
    expect(d.arrivals[0].id).toBe(confirmedId)

    expect(d.activity.length).toBeGreaterThanOrEqual(4)
  })
})
