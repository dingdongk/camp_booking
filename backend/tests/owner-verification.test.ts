import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { removeFile } from '../src/db/storage.js'

// The whole team shares this database and it has no seed data (see database/README.md), so this
// file creates its own throwaway accounts/campsite below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER_A = `owner-verification-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `owner-verification-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `owner-verification-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
let campsiteId = ''

const PDF_HEADER = Buffer.from('%PDF-1.4\n')
const pdf = (size = 64) => Buffer.concat([PDF_HEADER, Buffer.alloc(size)]).toString('base64')
const notAFile = () => Buffer.from('this is plain text, not a real document').toString('base64')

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
    name: 'Verification Test Campsite',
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
    const { rows: docs } = await pool.query<{ storage_path: string }>(
      `select vd.storage_path from verification_documents vd
         join verification_requests vr on vr.id = vd.request_id
        where vr.campsite_id = $1`,
      [campsiteId],
    )
    for (const d of docs) await removeFile('verification-docs', d.storage_path).catch(() => {})
    await pool.query('delete from campsites where id = $1', [campsiteId]) // cascades requests + documents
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

const url = () => `/api/v1/owner/campsites/${campsiteId}/verification`

describe.skipIf(!ready)('owner verification', () => {
  test('owner B cannot see owner A campsite verification -> 404', async () => {
    const res = await request(app).get(url()).set('Authorization', `Bearer ${tokenB}`)
    expect(res.status).toBe(404)
  })

  test('a camper cannot reach owner verification endpoints -> 403', async () => {
    const res = await request(app).get(url()).set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })

  test('before any submission, GET returns no request', async () => {
    const res = await request(app).get(url()).set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.request).toBeNull()
    expect(res.body.nextReconfirmation).toBeNull()
  })

  test('submitting with no documents -> 400', async () => {
    const res = await request(app).post(url()).set('Authorization', `Bearer ${tokenA}`).send({ documents: [] })
    expect(res.status).toBe(400)
  })

  test('submitting an unsupported file type -> 400 invalid_file_type', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documents: [{ docType: 'Business registration', fileName: 'note.txt', data: notAFile() }] })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('invalid_file_type')
  })

  test('a valid submission -> 201, then GET reflects the pending request, its document and its note', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        documents: [{ docType: 'Business registration', referenceNo: '0312-LD-2026', fileName: 'license.pdf', data: pdf() }],
        note: 'Business registration renewed last month, certificate on the way.',
      })
    expect(res.status).toBe(201)

    const get = await request(app).get(url()).set('Authorization', `Bearer ${tokenA}`)
    expect(get.status).toBe(200)
    expect(get.body.request.status).toBe('pending')
    expect(get.body.request.note).toBe('Business registration renewed last month, certificate on the way.')
    expect(get.body.request.docs).toHaveLength(1)
    expect(get.body.request.docs[0].name).toBe('license.pdf')
    expect(get.body.request.docs[0].status).toBe('pending')
    expect(get.body.request.docs[0].storagePath).toBeTruthy()
  })

  test('a second submission while one is pending -> 409', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documents: [{ docType: 'Fire safety certificate', fileName: 'fire.pdf', data: pdf() }] })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('verification_pending')
  })

  test('after the admin approves it directly (ADM-07 out of scope here), GET returns nextReconfirmation', async () => {
    await pool.query(
      `update verification_requests set status = 'approved', reviewed_at = now()
        where campsite_id = $1 and status = 'pending'`,
      [campsiteId],
    )
    await pool.query('update campsites set active_confirmed_at = now() where id = $1', [campsiteId])

    const res = await request(app).get(url()).set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body.request.status).toBe('approved')
    expect(res.body.nextReconfirmation).toBeTruthy()
  })

  test('resubmitting after approval creates a new pending request without losing the approved one', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ documents: [{ docType: 'Land use document', fileName: 'land.pdf', data: pdf() }] })
    expect(res.status).toBe(201)

    const { rows } = await pool.query<{ status: string }>(
      'select status from verification_requests where campsite_id = $1 order by created_at',
      [campsiteId],
    )
    expect(rows.map((r) => r.status)).toEqual(['approved', 'pending'])

    const get = await request(app).get(url()).set('Authorization', `Bearer ${tokenA}`)
    expect(get.body.request.status).toBe('pending')
  })
})
