import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { putFile, removeFile } from '../src/db/storage.js'

// The whole team shares this database and it has no seed data (see database/README.md), so this
// file creates its own throwaway accounts and files below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)

const PASSWORD = 'Abcdefgh1!'
const EMAIL_A = `uploads-test-a-${Date.now()}@vietcamp.test`
const EMAIL_B = `uploads-test-b-${Date.now()}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let userIdA = ''
const createdFiles: { bucket: string; path: string }[] = []

if (dbUp && authUp) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_A, password: PASSWORD, fullName: 'Uploads Test A', role: 'camper' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_B, password: PASSWORD, fullName: 'Uploads Test B', role: 'camper' })
  const loginA = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_A, password: PASSWORD })
  const loginB = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_B, password: PASSWORD })
  tokenA = loginA.body.accessToken
  tokenB = loginB.body.accessToken
  userIdA = loginA.body.user.id
}

afterAll(async () => {
  if (dbUp && authUp) {
    for (const f of createdFiles) await removeFile(f.bucket, f.path).catch(() => {})
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    for (const email of [EMAIL_A, EMAIL_B]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

const PDF_HEADER = Buffer.from('%PDF-1.4\n')
const pdf = (size = 64) => Buffer.concat([PDF_HEADER, Buffer.alloc(size)])

// Forces supertest to buffer a non-JSON, non-text response into res.body as a Buffer.
const asBuffer = (res: import('node:http').IncomingMessage, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = []
  res.on('data', (c: Buffer) => chunks.push(c))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

describe.skipIf(!dbUp || !authUp)('GET /api/v1/files/:bucket/*path', () => {
  test('the owner can read a private file back; another user is refused', async () => {
    // No upload HTTP endpoint exists any more (file-handling is internal-only; see
    // campsites.service.ts) - fixtures for this read-only route are created directly in Storage.
    const path = `${userIdA}/${Date.now()}.pdf`
    await putFile('verification-docs', path, pdf(), 'application/pdf')
    createdFiles.push({ bucket: 'verification-docs', path })

    const forbidden = await request(app).get(`/api/v1/files/verification-docs/${path}`).set('Authorization', `Bearer ${tokenB}`)
    expect(forbidden.status).toBe(403)

    const ok = await request(app)
      .get(`/api/v1/files/verification-docs/${path}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .buffer(true)
      .parse(asBuffer)
    expect(ok.status).toBe(200)
    expect(ok.headers['content-type']).toBe('application/pdf')
    expect((ok.body as Buffer).subarray(0, 4).toString('ascii')).toBe('%PDF')
  })
})
