import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, describe, expect, test } from 'vitest'
import { app } from '../src/app.js'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'

// The whole team shares this database and it has no seed data (see database/README.md), so this
// file creates its own throwaway accounts below and deletes them again in afterAll.
const dbUp = env.DATABASE_URL ? await pool.query('select 1').then(() => true, () => false) : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)

const PASSWORD = 'Abcdefgh1!'
const OWNER_EMAIL = `auth-test-owner-${Date.now()}@vietcamp.test`
const SUSPENDED_EMAIL = `auth-test-suspended-${Date.now()}@vietcamp.test`

if (dbUp && authUp) {
  await request(app).post('/api/v1/auth/register').send({ email: OWNER_EMAIL, password: PASSWORD, fullName: 'Auth Test Owner', role: 'owner' })
  await request(app).post('/api/v1/auth/register').send({ email: SUSPENDED_EMAIL, password: PASSWORD, fullName: 'Auth Test Suspended', role: 'camper' })
  await pool.query("update profiles set status = 'suspended' where email = $1", [SUSPENDED_EMAIL])
}

afterAll(async () => {
  if (dbUp && authUp) {
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    for (const email of [OWNER_EMAIL, SUSPENDED_EMAIL]) {
      const found = data.users.find((u) => u.email === email)
      if (found) await admin.auth.admin.deleteUser(found.id)
    }
  }
  await pool.end()
})

describe.skipIf(!dbUp || !authUp)('POST /api/v1/auth/login', () => {
  test('correct credentials -> 200 with the user, cookie set, no refresh token in the body', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: OWNER_EMAIL, password: PASSWORD })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ user: { role: 'owner', status: 'active' } })
    expect(res.body).not.toHaveProperty('refreshToken')

    const cookie = res.headers['set-cookie']?.[0] ?? ''
    expect(cookie).toContain('vc_refresh=')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/api/v1/auth')

    // the access token this just issued works against the rest of the API
    const me = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${res.body.accessToken}`)
    expect(me.status).toBe(200)
    expect(me.body.role).toBe('owner')
  })

  test('wrong password -> 401', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: OWNER_EMAIL, password: 'wrong-password' })
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('invalid_credentials')
  })

  test('suspended account -> 403, no cookie set', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: SUSPENDED_EMAIL, password: PASSWORD })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('account_suspended')
    expect(res.headers['set-cookie']).toBeUndefined()
  })
})

describe.skipIf(!dbUp || !authUp)('POST /api/v1/auth/register', () => {
  test('role admin -> 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: `test-${Date.now()}@vietcamp.test`, password: 'Abcdefgh1!', fullName: 'Test', role: 'admin' })
    expect(res.status).toBe(400)
  })

  test('email already used -> 409', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: OWNER_EMAIL, password: 'Abcdefgh1!', fullName: 'Test', role: 'camper' })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('duplicate')
  })

  test('new camper -> 201', async () => {
    const email = `test-${Date.now()}@vietcamp.test`
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: 'Abcdefgh1!', fullName: 'Test Camper', role: 'camper' })
    expect(res.status).toBe(201)

    // clean up the account this test created
    const admin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!)
    const { data } = await admin.auth.admin.listUsers()
    const created = data.users.find((u) => u.email === email)
    if (created) await admin.auth.admin.deleteUser(created.id)
  })
})

describe.skipIf(!dbUp || !authUp)('POST /api/v1/auth/refresh', () => {
  test('with the cookie from login -> new token; without it -> 401', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email: OWNER_EMAIL, password: PASSWORD })
    const cookie = loginRes.headers['set-cookie'][0]

    const ok = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)
    expect(ok.status).toBe(200)
    expect(ok.body.user.role).toBe('owner')
    expect(ok.headers['set-cookie']).toBeDefined()

    const missing = await request(app).post('/api/v1/auth/refresh')
    expect(missing.status).toBe(401)
  })
})

describe.skipIf(!dbUp || !authUp)('POST /api/v1/auth/logout', () => {
  test('revokes the session: refreshing with the old cookie afterwards fails', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email: OWNER_EMAIL, password: PASSWORD })
    const cookie = loginRes.headers['set-cookie'][0]

    const out = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
    expect(out.status).toBe(204)

    const after = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)
    expect(after.status).toBe(401)
  })
})

describe.skipIf(!dbUp || !authUp)('POST /api/v1/auth/forgot-password', () => {
  test('unknown email -> still 200', async () => {
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@vietcamp.test' })
    expect(res.status).toBe(200)
  })
})
