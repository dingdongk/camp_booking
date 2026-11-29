import express from 'express'
import { EventEmitter } from 'node:events'
import request from 'supertest'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { app } from '../src/app.js'
import { requestLogger } from '../src/middleware/requestLogger.js'
import { errorHandler } from '../src/middleware/errorHandler.js'

let records: Record<string, unknown>[]
beforeEach(() => {
  records = []
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((line: string) => records.push(JSON.parse(line)))
  }
})
afterEach(() => vi.restoreAllMocks())

test('Swagger and health have correlated lifecycle records and response headers', async () => {
  for (const path of ['/health', '/api/docs.json']) {
    const res = await request(app).get(path).set('X-Request-ID', 'swagger-test')
    expect(res.status).toBe(200)
    expect(res.headers['x-request-id']).toBe('swagger-test')
    const lifecycle = records.filter((line) => line.path === path)
    expect(lifecycle.map((line) => line.event)).toEqual(['request.started', 'request.completed'])
    expect(lifecycle[1]).toMatchObject({ requestId: 'swagger-test', status: 200, service: 'backend' })
    expect(Number(lifecycle[1].durationMs)).toBeGreaterThanOrEqual(0)
  }
})

test('invalid IDs are replaced and concurrent requests do not mix IDs', async () => {
  const results = await Promise.all([
    request(app).get('/health').set('X-Request-ID', 'a'.repeat(65)),
    request(app).get('/health'),
    request(app).get('/health').set('X-Request-ID', 'parallel-valid'),
  ])
  const ids = results.map((res) => res.headers['x-request-id'])
  expect(new Set(ids).size).toBe(3)
  expect(ids[0]).toMatch(/^[a-f0-9-]{36}$/)
  expect(ids[2]).toBe('parallel-valid')
  for (const id of ids) expect(records.filter((line) => line.requestId === id)).toHaveLength(2)
})

test('401 and 404 preserve responses and expose the correlation header for CORS', async () => {
  for (const [path, status] of [['/api/v1/me', 401], ['/no-route', 404]] as const) {
    const res = await request(app).get(path).set('Origin', 'http://localhost:5173')
    expect(res.status).toBe(status)
    expect(res.headers['access-control-expose-headers']).toContain('X-Request-ID')
    expect(records).toContainEqual(expect.objectContaining({
      event: 'request.failed', requestId: res.headers['x-request-id'], status,
    }))
  }
})

test('invalid JSON and unexpected failures are logged without secrets or error messages', async () => {
  const fixture = express()
  fixture.use(requestLogger, express.json())
  fixture.post('/fail', () => { throw new Error('password=private-secret SQL data') })
  fixture.use(errorHandler)
  const invalid = await request(fixture).post('/fail?token=private-secret')
    .set('Authorization', 'Bearer private-secret').set('Content-Type', 'application/json')
    .send('{"password":"private-secret"')
  expect(invalid.status).toBe(400)
  expect(invalid.body.error).toBe('invalid_json')
  const failure = await request(fixture).post('/fail').send({ password: 'private-secret' })
  expect(failure.status).toBe(500)
  expect(failure.body.error).toBe('internal_error')
  expect(records).toContainEqual(expect.objectContaining({ event: 'request.failed', status: 500, stack: expect.any(Array) }))
  expect(JSON.stringify(records)).not.toContain('private-secret')
  expect(JSON.stringify(records)).not.toContain('SQL data')
})

test('an early disconnect logs once as aborted rather than successful', () => {
  const req = { get: () => undefined, method: 'GET', path: '/slow' }
  const res = Object.assign(new EventEmitter(), { setHeader: vi.fn(), statusCode: 200, writableFinished: false })
  requestLogger(req as never, res as never, vi.fn())
  res.emit('close')
  res.emit('finish')
  expect(records.map((line) => line.event)).toEqual(['request.started', 'request.aborted'])
  expect(records[1].status).toBe(499)
})
