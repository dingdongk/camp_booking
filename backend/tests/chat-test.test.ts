import { createClient } from '@supabase/supabase-js'
import request from 'supertest'
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { env } from '../src/config/env.js'
import { pool } from '../src/db/pool.js'
import { deleteTestUsersByEmail } from './testCleanup.js'

const { app } = await import('../src/app.js')

const dbUp = env.DATABASE_URL
  ? await pool.query('select 1').then(() => true, () => false)
  : false
const authUp = Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY)
const ready = dbUp && authUp

const PASSWORD = 'Abcdefgh1!'
const stamp = Date.now()
const CAMPER_A_EMAIL = `chat-camper-a-${stamp}@vietcamp.test`
const CAMPER_B_EMAIL = `chat-camper-b-${stamp}@vietcamp.test`

const admin = ready ? createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!) : null

let tokenA = ''
let tokenB = ''
const createdSessionIds: string[] = []

afterAll(async () => {
  if (ready) {
    if (createdSessionIds.length) {
      await pool.query('delete from chat_messages where session_id = any($1)', [createdSessionIds])
      await pool.query('delete from chat_sessions where id = any($1)', [createdSessionIds])
    }
    await deleteTestUsersByEmail(pool, admin!, [CAMPER_A_EMAIL, CAMPER_B_EMAIL])
  }
  await pool.end()
})

if (ready) {
  for (const email of [CAMPER_A_EMAIL, CAMPER_B_EMAIL]) {
    const registration = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, fullName: 'Chat Test Camper', role: 'camper' })
    if (registration.status !== 201) {
      throw new Error(`Registration failed: ${JSON.stringify(registration.body)}`)
    }
  }

  const loginA = await request(app).post('/api/v1/auth/login').send({ email: CAMPER_A_EMAIL, password: PASSWORD })
  const loginB = await request(app).post('/api/v1/auth/login').send({ email: CAMPER_B_EMAIL, password: PASSWORD })
  if (loginA.status !== 200 || loginB.status !== 200) {
    throw new Error(`Login failed: ${JSON.stringify(loginA.body)} / ${JSON.stringify(loginB.body)}`)
  }
  tokenA = loginA.body.accessToken
  tokenB = loginB.body.accessToken
}

const realFetch = globalThis.fetch
const aiUrl = 'https://ai.example/internal/chat'

function mockAiFetch(handler: (init: RequestInit) => { ok: boolean; status: number; json: () => Promise<unknown> } | Promise<never>) {
  return vi.fn((url: string, init: RequestInit) => (String(url) === aiUrl ? handler(init) : realFetch(url, init)))
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  env.AI_SERVICE_URL = 'https://ai.example'
  env.AI_SERVICE_TOKEN = 'ai-secret'
})

afterEach(() => {
  vi.unstubAllGlobals()
  env.AI_SERVICE_URL = undefined
  env.AI_SERVICE_TOKEN = undefined
})

describe('POST /api/v1/chat/guest', () => {
  test('missing AI_SERVICE_URL/TOKEN -> 503', async () => {
    env.AI_SERVICE_URL = undefined
    const res = await request(app).post('/api/v1/chat/guest').send({ message: 'hi', history: [] })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_service_not_configured')
  })

  test('no auth needed, forwards message/history to AI as-is', async () => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ reply: 'Here are some options.', filters: {}, campsite_ids: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat/guest').send({
      message: 'camping near a waterfall',
      history: [{ role: 'user', content: 'hi' }],
    })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reply: 'Here are some options.', filters: {}, campsite_ids: [] })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://ai.example/internal/chat')
    expect(init.headers.Authorization).toBe('Bearer ai-secret')
    const body = JSON.parse(init.body)
    expect(body.message).toBe('camping near a waterfall')
    expect(body.history).toEqual([{ role: 'user', content: 'hi' }])
  })

  test('history longer than CHAT_HISTORY_MAX_MESSAGES is trimmed to the last N entries', async () => {
    fetchMock = mockAiFetch(() => ({
      ok: true, status: 200,
      json: async () => ({ reply: 'ok', filters: {}, campsite_ids: [] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const longHistory: { role: 'user' | 'assistant'; content: string }[] = Array.from(
      { length: env.CHAT_HISTORY_MAX_MESSAGES + 5 },
      (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `turn ${i}` }),
    )
    const res = await request(app).post('/api/v1/chat/guest').send({ message: 'hi', history: longHistory })

    expect(res.status).toBe(200)
    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body)
    expect(body.history).toHaveLength(env.CHAT_HISTORY_MAX_MESSAGES)
    expect(body.history).toEqual(longHistory.slice(-env.CHAT_HISTORY_MAX_MESSAGES))
  })

  test('missing history field -> 400', async () => {
    const res = await request(app).post('/api/v1/chat/guest').send({ message: 'hi' })
    expect(res.status).toBe(400)
  })

  test('sessionId in the body is rejected by the schema', async () => {
    const res = await request(app).post('/api/v1/chat/guest').send({
      message: 'hi', history: [], sessionId: '11111111-1111-4111-8111-111111111111',
    })
    expect(res.status).toBe(400)
  })

  test('AI service returns an error status -> same status surfaced', async () => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: false, status: 503,
      json: async () => ({ detail: 'The chat agent is unavailable.' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat/guest').send({ message: 'hi', history: [] })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_error')
  })

  test('network failure reaching the AI service -> 503', async () => {
    fetchMock = vi.fn().mockRejectedValue(new Error('connection refused'))
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat/guest').send({ message: 'hi', history: [] })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_unavailable')
  })
})

describe('POST /api/v1/chat (Camper)', () => {
  test('no token -> 401', async () => {
    const res = await request(app).post('/api/v1/chat').send({ message: 'hi' })
    expect(res.status).toBe(401)
  })

  test('invalid token -> 401', async () => {
    const res = await request(app).post('/api/v1/chat').set('Authorization', 'Bearer not-a-real-token').send({ message: 'hi' })
    expect(res.status).toBe(401)
  })
})

describe.skipIf(!ready)('POST /api/v1/chat (Camper, real auth + DB)', () => {
  test('first message with no sessionId creates a session and persists both messages', async () => {
    fetchMock = mockAiFetch(() => ({
      ok: true, status: 200,
      json: async () => ({ reply: 'Found 3 campsites in Ninh Binh.', filters: {}, campsite_ids: ['11111111-1111-4111-8111-111111111111'] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Find campsite in Ninh Binh' })

    expect(res.status).toBe(200)
    expect(res.body.sessionId).toBeTruthy()
    expect(res.body.reply).toBe('Found 3 campsites in Ninh Binh.')
    createdSessionIds.push(res.body.sessionId)

    const messages = await pool.query(
      'select role, content from chat_messages where session_id = $1 order by id asc',
      [res.body.sessionId],
    )
    expect(messages.rows).toHaveLength(2)
    expect(messages.rows[0]).toMatchObject({ role: 'user', content: 'Find campsite in Ninh Binh' })
    expect(messages.rows[1]).toMatchObject({ role: 'assistant', content: 'Found 3 campsites in Ninh Binh.' })
  })

  test('reusing sessionId loads history from Supabase, ignoring any client-sent history field', async () => {
    fetchMock = mockAiFetch(() => ({
      ok: true, status: 200,
      json: async () => ({ reply: 'ok', filters: {}, campsite_ids: [] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const first = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'Find campsite in Ninh Binh' })
    const sessionId = first.body.sessionId
    createdSessionIds.push(sessionId)

    fetchMock.mockClear()
    const second = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ sessionId, message: 'under 500k too' })

    expect(second.status).toBe(200)
    const [, init] = fetchMock.mock.calls[0]
    const body = JSON.parse(init.body)
    expect(body.history).toEqual([
      { role: 'user', content: 'Find campsite in Ninh Binh' },
      { role: 'assistant', content: 'ok' },
    ])
  })

  test('sessionId belonging to another camper -> 404, AI never called', async () => {
    fetchMock = mockAiFetch(() => ({
      ok: true, status: 200,
      json: async () => ({ reply: 'ok', filters: {}, campsite_ids: [] }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const owned = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'hi' })
    createdSessionIds.push(owned.body.sessionId)

    fetchMock.mockClear()
    const res = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ sessionId: owned.body.sessionId, message: 'hijack attempt' })

    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('AI error -> no messages persisted for that turn', async () => {
    fetchMock = mockAiFetch(() => ({
      ok: false, status: 503,
      json: async () => ({ detail: 'unavailable' }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'hi' })

    expect(res.status).toBe(503)

    const session = await pool.query(
      `select id from chat_sessions where user_id = (select id from profiles where email = $1)
       order by created_at desc limit 1`,
      [CAMPER_A_EMAIL],
    )
    expect(session.rows[0]).toBeTruthy()
    createdSessionIds.push(session.rows[0].id)
    const messages = await pool.query('select 1 from chat_messages where session_id = $1', [session.rows[0].id])
    expect(messages.rows).toHaveLength(0)
  })

  test('sending a history field in the body is rejected by the schema', async () => {
    const res = await request(app)
      .post('/api/v1/chat')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ message: 'hi', history: [{ role: 'user', content: 'x' }] })
    expect(res.status).toBe(400)
  })
})
