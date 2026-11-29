import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { tracedFetch } from '../src/api/transport.ts'
import { installErrorLogging, reportRuntimeError } from '../src/utils/logger.ts'

test('transport preserves response/body, forwards ID, logs safe metadata and statuses', async () => {
  const records: Record<string, unknown>[] = []
  for (const level of ['info', 'warn', 'error'] as const) mock.method(console, level, (line: string) => records.push(JSON.parse(line)))
  const payload = new Response(JSON.stringify({ private: 'secret-value' }), { status: 200, headers: { 'X-Request-ID': 'trace-test' } })
  mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('X-Request-ID'), 'trace-test')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer secret-value')
    assert.equal(init.credentials, 'include')
    return payload
  })
  try {
    const response = await tracedFetch('/api/v1/items?token=secret-value', {
      headers: { Authorization: 'Bearer secret-value', 'X-Request-ID': 'trace-test' }, credentials: 'include',
    })
    assert.equal(response, payload)
    assert.deepEqual(await response.json(), { private: 'secret-value' })
    assert.deepEqual(records.map((r) => r.event), ['request.started', 'request.completed'])
    assert.equal(records[1].requestId, 'trace-test')
    assert.equal(records[1].status, 200)
    assert.equal(records[1].path, '/api/v1/items')
    assert.ok(Number(records[1].durationMs) >= 0)
    assert.ok(!JSON.stringify(records).includes('secret-value'))
  } finally { mock.restoreAll() }
})

test('HTTP errors remain responses; network errors are rethrown without leaking content', async () => {
  const records: Record<string, unknown>[] = []
  for (const level of ['info', 'warn', 'error'] as const) mock.method(console, level, (line: string) => records.push(JSON.parse(line)))
  try {
    mock.method(globalThis, 'fetch', async () => new Response('private-content', { status: 401 }))
    assert.equal((await tracedFetch('/auth/login')).status, 401)
    mock.restoreAll()
    for (const level of ['info', 'warn', 'error'] as const) mock.method(console, level, (line: string) => records.push(JSON.parse(line)))
    const failure = new Error('private-content')
    mock.method(globalThis, 'fetch', async () => { throw failure })
    await assert.rejects(tracedFetch('/items', { headers: { 'X-Request-ID': 'invalid id' } }), (error) => error === failure)
    assert.equal(records.at(-1)?.errorCode, 'network_error')
    assert.match(String(records.at(-1)?.requestId), /^[a-f0-9-]{36}$/)
    assert.ok(!JSON.stringify(records).includes('private-content'))
  } finally { mock.restoreAll() }
})

test('runtime errors are sanitized, deduplicated, and browser listeners can be removed', () => {
  const lines: string[] = []
  const events = new EventTarget()
  Object.defineProperty(globalThis, 'window', { value: events, configurable: true })
  mock.method(console, 'error', (line: string) => lines.push(line))
  try {
    const dispose = installErrorLogging()
    const failure = new Error('private-password')
    failure.stack = 'Error: private-password\n at save (https://app.example/app.js?token=private-password:10:2)'
    reportRuntimeError('react.error', failure)
    const event = Object.assign(new Event('error'), { error: failure })
    events.dispatchEvent(event)
    assert.equal(lines.length, 1)
    assert.ok(!lines[0].includes('private-password'))
    dispose()
    events.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'private-password' }))
    assert.equal(lines.length, 1)
  } finally {
    mock.restoreAll()
    Reflect.deleteProperty(globalThis, 'window')
  }
})

test('retry attempts retain correlation but have distinct attempt IDs; aborts are identified', async () => {
  const records: Record<string, unknown>[] = []
  for (const level of ['info', 'warn', 'error'] as const) mock.method(console, level, (line: string) => records.push(JSON.parse(line)))
  let attempt = 0
  mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    if (init.signal?.aborted) throw init.signal.reason
    return new Response(null, { status: ++attempt === 1 ? 401 : 204 })
  })
  try {
    const init = { headers: { 'X-Request-ID': 'retry-trace' } }
    assert.equal((await tracedFetch('/items', init)).status, 401)
    assert.equal((await tracedFetch('/items', init)).status, 204)
    const starts = records.filter((r) => r.event === 'request.started')
    assert.equal(starts[0].requestId, starts[1].requestId)
    assert.notEqual(starts[0].attemptId, starts[1].attemptId)
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(tracedFetch('/items', { signal: controller.signal }))
    assert.equal(records.at(-1)?.errorCode, 'request_aborted')
  } finally { mock.restoreAll() }
})
