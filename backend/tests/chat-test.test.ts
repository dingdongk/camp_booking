import request from 'supertest'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { env } from '../src/config/env.js'

const { app } = await import('../src/app.js')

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

describe('POST /api/v1/chat', () => {
  test('missing AI_SERVICE_URL/TOKEN -> 503', async () => {
    env.AI_SERVICE_URL = undefined
    const res = await request(app).post('/api/v1/chat').send({ message: 'hi' })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_service_not_configured')
  })

  test('forwards message/history to AI with the backend-to-AI token, not a user JWT', async () => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ reply: 'Here are some options.', filters: {}, campsite_ids: [] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat').send({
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
    expect(body.user_id).toBeTruthy()
    expect(body.session_id).toBeTruthy()
  })

  test('AI service returns an error status -> same status surfaced', async () => {
    fetchMock = vi.fn().mockResolvedValue({
      ok: false, status: 503,
      json: async () => ({ detail: 'The chat agent is unavailable.' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat').send({ message: 'hi' })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_error')
  })

  test('network failure reaching the AI service -> 503', async () => {
    fetchMock = vi.fn().mockRejectedValue(new Error('connection refused'))
    vi.stubGlobal('fetch', fetchMock)

    const res = await request(app).post('/api/v1/chat').send({ message: 'hi' })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('ai_unavailable')
  })
})
