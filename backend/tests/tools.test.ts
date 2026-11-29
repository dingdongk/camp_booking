import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { reserve } from '../src/modules/bookings/capacity.js'

// The whole team shares this database (see database/README.md), so this file creates its own
// throwaway owner/campsites below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const toolsUp = Boolean(env.TOOL_API_TOKEN)
const ready = dbUp && authUp && toolsUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER = `tools-owner-${stamp}@vietcamp.test`
const EMAIL_OWNER_DRAFT = `tools-owner-draft-${stamp}@vietcamp.test`

let tokenOwner = ''
let listedId = ''
let draftId = ''

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER, password: PASSWORD, fullName: 'Tools Owner', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_DRAFT, password: PASSWORD, fullName: 'Tools Owner Draft', role: 'owner' })
  const login = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER, password: PASSWORD })
  tokenOwner = login.body.accessToken
  // An owner may only have one campsite (see owner-one-campsite-publish-only.md), so the draft
  // campsite below needs its own, separate owner - it cannot be a second campsite for tokenOwner.
  const tokenOwnerDraft = (await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_DRAFT, password: PASSWORD })).body.accessToken

  const listed = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenOwner}`).send({
    name: 'Tools Test Listed Site',
    province: 'Ninh Binh',
    address: '1 Tools Street',
    latitude: 20.25,
    longitude: 105.97,
    category: 'lakeside',
    description: 'A lakeside site for tool tests.',
    basePriceVnd: 500000,
    maxCapacity: 10,
    services: ['Firewood delivery', 'Kayak hire'],
    listingStatus: 'listed',
  })
  listedId = listed.body.id

  const draft = await request(app).post('/api/v1/owner/campsites').set('Authorization', `Bearer ${tokenOwnerDraft}`).send({
    name: 'Tools Test Draft Site',
    province: 'Ninh Binh',
    address: '2 Tools Street',
    latitude: 20.26,
    longitude: 105.98,
    category: 'lakeside',
    description: 'Should never appear to the AI.',
    basePriceVnd: 400000,
    maxCapacity: 10,
    listingStatus: 'draft',
  })
  draftId = draft.body.id
}

afterAll(async () => {
  if (ready) {
    for (const id of [listedId, draftId]) {
      if (id) {
        await pool.query('delete from bookings where campsite_id = $1', [id])
        await pool.query('delete from campsites where id = $1', [id])
      }
    }
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    for (const email of [EMAIL_OWNER, EMAIL_OWNER_DRAFT]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

async function vnDay(offset: number): Promise<string> {
  return (await pool.query(`select (vn_today() + $1::int)::text d`, [offset])).rows[0].d as string
}

describe.skipIf(!ready)('internal AI tool catalog', () => {
  test('no token -> 401', async () => {
    const res = await request(app).get('/internal/tools/search-campsites')
    expect(res.status).toBe(401)
  })

  test('wrong token -> 401', async () => {
    const res = await request(app).get('/internal/tools/search-campsites').set('Authorization', 'Bearer not-the-real-token')
    expect(res.status).toBe(401)
  })

  test('a user JWT does not work here, only TOOL_API_TOKEN does -> 401', async () => {
    const res = await request(app).get('/internal/tools/search-campsites').set('Authorization', `Bearer ${tokenOwner}`)
    expect(res.status).toBe(401)
  })

  test('search-campsites: province/category/guests/maxPrice/services filters match, draft is excluded', async () => {
    const res = await request(app)
      .get('/internal/tools/search-campsites')
      .query({ province: 'Ninh Binh', category: 'lakeside', guests: '4', maxPriceVnd: '600000', services: 'Kayak hire' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    const ids = res.body.map((c: { id: string }) => c.id)
    expect(ids).toContain(listedId)
    expect(ids).not.toContain(draftId)
    const found = res.body.find((c: { id: string }) => c.id === listedId)
    expect(found).toMatchObject({ name: 'Tools Test Listed Site', basePriceVnd: 500000, maxCapacity: 10, isActive: true })
  })

  test('search-campsites: description matches a word in the description column', async () => {
    const res = await request(app)
      .get('/internal/tools/search-campsites')
      .query({ description: 'tool' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    const ids = res.body.map((c: { id: string }) => c.id)
    expect(ids).toContain(listedId)
    expect(ids).not.toContain(draftId)
  })

  test('search-campsites: description matching no campsite returns an empty array', async () => {
    const res = await request(app)
      .get('/internal/tools/search-campsites')
      .query({ description: 'xyznomatch' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })

  test('search-campsites: a filter matching neither test campsite excludes both', async () => {
    const res = await request(app)
      .get('/internal/tools/search-campsites')
      .query({ guests: '999' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    const ids = res.body.map((c: { id: string }) => c.id)
    expect(ids).not.toContain(listedId)
    expect(ids).not.toContain(draftId)
  })

  test('get campsite: returns the listed campsite', async () => {
    const res = await request(app).get(`/internal/tools/campsites/${listedId}`).set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ id: listedId, name: 'Tools Test Listed Site' })
  })

  test('get campsite: a draft campsite is invisible to the AI -> 404', async () => {
    const res = await request(app).get(`/internal/tools/campsites/${draftId}`).set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(404)
  })

  test('get campsite: unknown id -> 404', async () => {
    const res = await request(app)
      .get('/internal/tools/campsites/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(404)
  })

  test('availability: reflects a real booking', async () => {
    const day = await vnDay(500)
    const next = await vnDay(502)

    const client = await pool.connect()
    try {
      await client.query('begin')
      await reserve(client, listedId, day, next, 3)
      await client.query('commit')
    } catch (err) {
      await client.query('rollback')
      throw err
    } finally {
      client.release()
    }

    const res = await request(app)
      .get(`/internal/tools/campsites/${listedId}/availability`)
      .query({ from: day, to: next })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(200)
    const row = res.body.find((d: { day: string }) => d.day === day)
    expect(row).toMatchObject({ capacity: 10, booked: 3, remaining: 7, isClosed: false })
  })

  test('availability: a draft campsite -> 404', async () => {
    const res = await request(app)
      .get(`/internal/tools/campsites/${draftId}/availability`)
      .query({ from: '2027-01-01', to: '2027-01-02' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(404)
  })

  test('bad date format -> 400', async () => {
    const res = await request(app)
      .get(`/internal/tools/campsites/${listedId}/availability`)
      .query({ from: 'not-a-date', to: '2027-01-02' })
      .set('Authorization', `Bearer ${env.TOOL_API_TOKEN}`)
    expect(res.status).toBe(400)
  })
})
