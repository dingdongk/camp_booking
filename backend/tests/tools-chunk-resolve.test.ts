import request from 'supertest'
import { beforeEach, describe, expect, test, vi } from 'vitest'

process.env.TOOL_API_TOKEN = 'test-tool-token'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { app } = await import('../src/app.js')

beforeEach(() => query.mockReset())

const TOKEN = 'test-tool-token'
const url = () => '/internal/tools/campsite-chunks/resolve'
const ID_A = '11111111-1111-4111-8111-111111111111'

describe('POST /internal/tools/campsite-chunks/resolve', () => {
  test('no token -> 401', async () => {
    const res = await request(app).post(url()).send({ ids: [ID_A] })
    expect(res.status).toBe(401)
  })

  test('wrong token -> 401', async () => {
    const res = await request(app).post(url()).set('Authorization', 'Bearer nope').send({ ids: [ID_A] })
    expect(res.status).toBe(401)
  })

  test('empty ids array -> 400', async () => {
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids: [] })
    expect(res.status).toBe(400)
  })

  test('more than 50 ids -> 400', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `11111111-1111-4111-8111-${i.toString().padStart(12, '0')}`)
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids })
    expect(res.status).toBe(400)
  })

  test('non-uuid id -> 400', async () => {
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids: ['not-a-uuid'] })
    expect(res.status).toBe(400)
  })

  test('returns chunks and maps columns to camelCase', async () => {
    query.mockResolvedValueOnce({
      rows: [{
        id: ID_A, campsite_id: 'c1', segment_type: 'facilities', section_key: 'facilities', chunk_index: 0,
        content: 'Facilities: Toilets',
      }],
    })
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids: [ID_A] })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      chunks: [{ id: ID_A, campsiteId: 'c1', segmentType: 'facilities', sectionKey: 'facilities', chunkIndex: 0, content: 'Facilities: Toilets' }],
    })
  })

  test('query only resolves indexed, hash-matching, listed chunks', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids: [ID_A] })
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('indexed_at is not null')
    expect(sql).toContain('indexed_hash = s.embedding_input_hash')
    expect(sql).toContain("listing_status = 'listed'")
    expect(params).toEqual([[ID_A]])
  })

  test('unresolvable ids (missing/unindexed/unlisted) yield an empty chunks array, not an error', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ ids: [ID_A] })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ chunks: [] })
  })
})
