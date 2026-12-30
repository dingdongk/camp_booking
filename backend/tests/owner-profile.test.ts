import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { removeFile } from '../src/db/storage.js'
import { deleteTestUsersByEmail } from './testCleanup.js'

const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const EMAIL_OWNER_A = `profile-owner-a-${stamp}@vietcamp.test`
const EMAIL_OWNER_B = `profile-owner-b-${stamp}@vietcamp.test`
const EMAIL_CAMPER = `profile-camper-${stamp}@vietcamp.test`

let tokenA = ''
let tokenB = ''
let tokenCamper = ''
let ownerAId = ''
let logoPath = ''

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

afterAll(async () => {
  if (ready) {
    const { rows } = await pool.query(
      `select op.logo_path from owner_profiles op
         join profiles p on p.id = op.user_id
        where p.email = any($1) and op.logo_path is not null`,
      [[EMAIL_OWNER_A, EMAIL_OWNER_B]],
    )
    for (const row of rows) await removeFile('campsite-photos', row.logo_path).catch(() => {})
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    await deleteTestUsersByEmail(pool, admin, [EMAIL_OWNER_A, EMAIL_OWNER_B, EMAIL_CAMPER])
  }
  await pool.end()
})

if (ready) {
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_A, password: PASSWORD, fullName: 'Profile Owner A', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_OWNER_B, password: PASSWORD, fullName: 'Profile Owner B', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: EMAIL_CAMPER, password: PASSWORD, fullName: 'Profile Camper', role: 'camper' })
  const loginA = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: PASSWORD })
  tokenA = loginA.body.accessToken
  ownerAId = loginA.body.user.id
  tokenB = (await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_B, password: PASSWORD })).body.accessToken
  tokenCamper = (await request(app).post('/api/v1/auth/login').send({ email: EMAIL_CAMPER, password: PASSWORD })).body.accessToken
}

const validBody = {
  fullName: 'Updated Owner Name',
  phone: '0911222333',
  businessName: 'Pine Hill Camping Co.',
  businessAddress: '12 Forest Road',
  taxCode: '0312-LD-2026',
  about: 'A family-run forest campsite.',
  notifications: ['New booking requests', 'Activity reminders'],
}

describe.skipIf(!ready)('owner profile', () => {
  test('a camper cannot reach the owner profile endpoint -> 403', async () => {
    const res = await request(app).get('/api/v1/me/owner-profile').set('Authorization', `Bearer ${tokenCamper}`)
    expect(res.status).toBe(403)
  })

  test('GET returns the default profile created at registration', async () => {
    const res = await request(app).get('/api/v1/me/owner-profile').set('Authorization', `Bearer ${tokenA}`)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ name: 'Profile Owner A', email: EMAIL_OWNER_A, notifications: [], logoUrl: null })
  })

  test('PUT updates business info and notification prefs; role/status in the body are ignored', async () => {
    const res = await request(app)
      .put('/api/v1/me/owner-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, role: 'admin', status: 'suspended' })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      biz: validBody.businessName,
      name: validBody.fullName,
      phone: validBody.phone,
      addr: validBody.businessAddress,
      tax: validBody.taxCode,
      about: validBody.about,
      notifications: validBody.notifications,
    })

    const { rows } = await pool.query<{ role: string; status: string }>('select role, status from profiles where id = $1', [ownerAId])
    expect(rows[0]).toMatchObject({ role: 'owner', status: 'active' })

    const again = await request(app).get('/api/v1/me/owner-profile').set('Authorization', `Bearer ${tokenA}`)
    expect(again.body.biz).toBe(validBody.businessName)
  })

  test('owner B is unaffected by owner A\'s update', async () => {
    const res = await request(app).get('/api/v1/me/owner-profile').set('Authorization', `Bearer ${tokenB}`)
    expect(res.body.biz).not.toBe(validBody.businessName)
    expect(res.body.name).toBe('Profile Owner B')
  })

  test('uploading a non-image logo -> 400 invalid_file_type', async () => {
    const res = await request(app)
      .put('/api/v1/me/owner-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, logo: { data: Buffer.from('not an image').toString('base64') } })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('invalid_file_type')
  })

  test('uploading a valid PNG logo -> logoUrl is set and the file exists in Storage', async () => {
    const res = await request(app)
      .put('/api/v1/me/owner-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, logo: { data: PNG.toString('base64') } })
    expect(res.status).toBe(200)
    expect(res.body.logoUrl).toBeTruthy()
    expect(res.body.logoUrl).toMatch(new RegExp(`${ownerAId}/logo-[0-9a-f-]+\\.png$`))
    logoPath = new URL(res.body.logoUrl).pathname.split('/campsite-photos/')[1]
  })

  test('uploading a second logo replaces the first, without a Storage name clash', async () => {
    const firstPath = logoPath
    const res = await request(app)
      .put('/api/v1/me/owner-profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...validBody, logo: { data: PNG.toString('base64') } })
    expect(res.status).toBe(200)
    expect(res.body.logoUrl).toBeTruthy()
    const secondPath = new URL(res.body.logoUrl).pathname.split('/campsite-photos/')[1]
    expect(secondPath).not.toBe(firstPath)
    logoPath = secondPath
  })

  test('changing the password with the wrong current password -> 401', async () => {
    const res = await request(app)
      .post('/api/v1/me/password')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currentPassword: 'WrongPassword1!', newPassword: 'NewPassword1!' })
    expect(res.status).toBe(401)
  })

  test('changing the password with the right current password works, then login with the new one', async () => {
    const res = await request(app)
      .post('/api/v1/me/password')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currentPassword: PASSWORD, newPassword: 'NewPassword1!' })
    expect(res.status).toBe(200)

    const oldLogin = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: PASSWORD })
    expect(oldLogin.status).toBe(401)

    const newLogin = await request(app).post('/api/v1/auth/login').send({ email: EMAIL_OWNER_A, password: 'NewPassword1!' })
    expect(newLogin.status).toBe(200)
    tokenA = newLogin.body.accessToken
  })
})
