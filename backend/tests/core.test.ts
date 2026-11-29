import express from 'express'
import { createServer, type Server } from 'node:http'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { z } from 'zod'

// The real middleware only verifies via JWKS now, so tests need one: a tiny local HTTP server
// publishing a key this file controls, instead of the project's real one in backend/.env.
const { publicKey, privateKey } = await generateKeyPair('ES256')
const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256' }
const jwksServer: Server = createServer((_req, res) => {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ keys: [jwk] }))
})
await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve))
const { port } = jwksServer.address() as { port: number }
process.env.SUPABASE_JWKS_URL = `http://127.0.0.1:${port}/jwks`

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { app } = await import('../src/app.js')
const { auth } = await import('../src/middleware/auth.js')
const { requireRole } = await import('../src/middleware/requireRole.js')
const { validate } = await import('../src/middleware/validate.js')
const { errorHandler } = await import('../src/middleware/errorHandler.js')
const { msUntilNextRun } = await import('../src/jobs/closeFinishedBookings.js')

const sign = (sub: string, key = privateKey, exp = '1h') =>
  new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'ES256', kid: 'test-key' }).setSubject(sub).setExpirationTime(exp).sign(key)

const profile = (role: string, status = 'active') => query.mockResolvedValueOnce({ rows: [{ role, status, full_name: 'Test User' }] })

beforeEach(() => query.mockReset())
afterAll(() => jwksServer.close())

describe('auth', () => {
  test('no token -> 401', async () => {
    const res = await request(app).get('/api/v1/me')
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'unauthorized', message: expect.any(String) })
  })

  test('token signed with another key -> 401', async () => {
    const { privateKey: otherKey } = await generateKeyPair('ES256')
    const token = await sign('u1', otherKey)
    const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(401)
    expect(res.body.error).toBe('invalid_token')
  })

  test('expired token -> 401', async () => {
    const token = await sign('u1', privateKey, '-1m')
    const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(401)
  })

  test('valid token -> current user', async () => {
    profile('owner')
    const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${await sign('u1')}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ id: 'u1', role: 'owner', status: 'active', fullName: 'Test User' })
  })

  test('suspended account -> 403', async () => {
    profile('camper', 'suspended')
    const res = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${await sign('u1')}`)
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('account_suspended')
  })

  test('unknown route -> 404 json', async () => {
    const res = await request(app).get('/api/v1/nope')
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('not_found')
  })
})

describe('requireRole + validate + errorHandler', () => {
  const t = express()
  t.use(express.json())
  t.post('/owner-only', auth, requireRole('owner'), validate({ body: z.object({ name: z.string().min(1) }) }), (req, res) => {
    res.json(req.body)
  })
  t.get('/db-error/:code', (req, _res, next) => {
    const errors: Record<string, object> = {
      capacity: { code: '23514', constraint: 'inventory_within_capacity' },
      other_check: { code: '23514', constraint: 'campsites_max_capacity_check' },
      '42501': { code: '42501' },
      XX000: { code: 'XX000' },
    }
    next(Object.assign(new Error('connection string with password=secret'), errors[req.params.code]))
  })
  t.use(errorHandler)

  test('wrong role -> 403', async () => {
    profile('camper')
    const res = await request(t).post('/owner-only').set('Authorization', `Bearer ${await sign('u1')}`).send({ name: 'x' })
    expect(res.status).toBe(403)
    expect(res.body.error).toBe('forbidden')
  })

  test('invalid body -> 400', async () => {
    profile('owner')
    const res = await request(t).post('/owner-only').set('Authorization', `Bearer ${await sign('u1')}`).send({ name: '' })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('invalid_input')
  })

  test('right role + valid body -> 200', async () => {
    profile('owner')
    const res = await request(t).post('/owner-only').set('Authorization', `Bearer ${await sign('u1')}`).send({ name: 'Pine' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ name: 'Pine' })
  })

  test('capacity constraint -> 409 with readable message', async () => {
    const res = await request(t).get('/db-error/capacity')
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'rule_violation', message: 'Not enough places left for the dates you picked.' })
  })

  test('other check constraint -> 400', async () => {
    const res = await request(t).get('/db-error/other_check')
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('invalid_input')
  })

  test('RLS refusal -> 403', async () => {
    const res = await request(t).get('/db-error/42501')
    expect(res.status).toBe(403)
  })

  test('unexpected error -> 500 without details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(t).get('/db-error/XX000')
    expect(res.status).toBe(500)
    expect(JSON.stringify(res.body)).not.toContain('password')
  })
})

describe('daily job timing', () => {
  test('next run is 00:05 Vietnam time', () => {
    const at = (iso: string) => msUntilNextRun(Date.parse(iso)) / 60000
    expect(at('2026-11-24T16:00:00Z')).toBe(65)     // 23:00 VN -> 00:05 next day
    expect(at('2026-11-24T17:04:00Z')).toBe(1)      // 00:04 VN
    expect(at('2026-11-24T17:05:00Z')).toBe(1440)   // exactly 00:05 VN -> tomorrow
  })
})
