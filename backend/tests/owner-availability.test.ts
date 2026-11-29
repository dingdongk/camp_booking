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
const EMAIL_OWNER_A = `owner-availability-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `owner-availability-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `owner-availability-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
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

  const created = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenA}`).send({
    name: 'Availability Test Campsite',
    province: 'Lam Dong (Da Lat)',
    address: '1 Test Street',
    latitude: 11.95,
    longitude: 108.44,
    category: 'forest_mountain',
    description: 'A quiet forest campsite.',
    basePriceVnd: 300000,
    maxCapacity: 20,
    listingStatus: 'draft',
  })
  campsiteId = created.body.id
}

afterAll(async () => {
  if (ready) {
    if (campsiteId) {
      await pool.query('delete from bookings where campsite_id = $1', [campsiteId])
      await pool.query('delete from campsites where id = $1', [campsiteId])
    }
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
  return (await pool.query(`select (vn_today() + $1::int)::text d`, [offset])).rows[0].d as string
}

describe.skipIf(!ready)('GET /api/v1/owner/campsites/:id/calendar', () => {
  test('a future month with no overrides -> every day follows max_capacity, no bookings', async () => {
    const day = await vnDay(150)
    const month = day.slice(0, 7)
    const res = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${month}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.site).toEqual({ id: campsiteId, name: 'Availability Test Campsite', cap: 20 })
    expect(res.body.closedCount).toBe(0)
    expect(res.body.bookings).toEqual([])
    const row = res.body.days.find((d: { date: string }) => d.date === day)
    expect(row).toMatchObject({ cap: 20, booked: 0, closed: false, kind: 'free' })
  })

  test('owner B cannot see owner A campsite -> 404', async () => {
    const day = await vnDay(150)
    const res = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${day.slice(0, 7)}`)
      .set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })

  test('a camper cannot reach owner endpoints -> 403', async () => {
    const res = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=2027-01`)
      .set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })

  test('bad month format -> 400', async () => {
    const res = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=2027-1`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(400)
  })
})

describe.skipIf(!ready)('PUT /api/v1/owner/campsites/:id/days/:date', () => {
  test('closing an empty day -> 200, the calendar reflects it', async () => {
    const day = await vnDay(160)
    const close = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: null, isClosed: true })
    expect(close.status).toBe(200)

    const after = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${day.slice(0, 7)}`)
      .set('Authorization', `Bearer ${tokenA}`)
    const row = after.body.days.find((d: { date: string }) => d.date === day)
    expect(row).toMatchObject({ closed: true, kind: 'off' })
    expect(after.body.closedCount).toBeGreaterThanOrEqual(1)

    const reopen = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: null, isClosed: false })
    expect(reopen.status).toBe(200)
  })

  test('setting a custom capacity for a day, then clearing the override restores the default', async () => {
    const day = await vnDay(170)
    const set = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: 5, isClosed: false })
    expect(set.status).toBe(200)

    const mid = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${day.slice(0, 7)}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(mid.body.days.find((d: { date: string }) => d.date === day)).toMatchObject({ cap: 5 })

    const clear = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: null, isClosed: false })
    expect(clear.status).toBe(200)

    const after = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${day.slice(0, 7)}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(after.body.days.find((d: { date: string }) => d.date === day)).toMatchObject({ cap: 20 })
  })

  test('a day with a real booking shows up in bookings[], and cannot be closed or shrunk below it', async () => {
    const day = await vnDay(400)
    const next = await vnDay(402)
    const camperId = (await request(app).get('/api/v1/me').set('Authorization', `Bearer ${tokenCamper}`)).body.id

    const client = await pool.connect()
    try {
      await client.query('begin')
      await reserve(client, campsiteId, day, next, 2)
      await client.query(
        `insert into bookings (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, status, contact_name, contact_phone, contact_email)
         values ($1, $2, $3, $4, 2, 600000, 'pending', 'Test Camper', '0900000000', 'owner-availability-test@vietcamp.test')`,
        [campsiteId, camperId, day, next],
      )
      await client.query('commit')
    } catch (err) {
      await client.query('rollback')
      throw err
    } finally {
      client.release()
    }

    const month = day.slice(0, 7)
    const calendar = await request(app)
      .get(`/api/v1/owner/campsites/${campsiteId}/calendar?month=${month}`)
      .set('Authorization', `Bearer ${tokenA}`)
    expect(calendar.body.bookings).toHaveLength(1)
    expect(calendar.body.bookings[0]).toMatchObject({ from: day, to: next, guests: 2, status: 'pending', camper: { name: 'Test Camper' } })
    expect(calendar.body.days.find((d: { date: string }) => d.date === day)).toMatchObject({ booked: 2 })

    const close = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: null, isClosed: true })
    expect(close.status).toBe(409)

    const shrink = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: 1, isClosed: false })
    expect(shrink.status).toBe(409)
  })

  test('owner B cannot change owner A campsite days -> 404', async () => {
    const day = await vnDay(161)
    const res = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/${day}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ capacityOverride: null, isClosed: true })
    expect(res.status).toBe(404)
  })

  test('bad date format -> 400', async () => {
    const res = await request(app)
      .put(`/api/v1/owner/campsites/${campsiteId}/days/not-a-date`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ capacityOverride: null, isClosed: true })
    expect(res.status).toBe(400)
  })
})
