import request from 'supertest'
import { beforeEach, describe, expect, test, vi } from 'vitest'

process.env.TOOL_API_TOKEN = 'test-tool-token'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { app } = await import('../src/app.js')

beforeEach(() => query.mockReset())

const TOKEN = 'test-tool-token'
const url = () => '/internal/tools/search-candidates'

describe('POST /internal/tools/search-candidates', () => {
  test('no token -> 401', async () => {
    const res = await request(app).post(url()).send({})
    expect(res.status).toBe(401)
  })

  test('more than 12 lexicalTerms -> 400', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ lexicalTerms: Array.from({ length: 13 }, (_, i) => `term${i}`) })
    expect(res.status).toBe(400)
  })

  test('more than 20 conditions -> 400', async () => {
    const conditions = Array.from({ length: 21 }, () => ({ field: 'max_capacity', op: 'gte', value: 1 }))
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ conditions })
    expect(res.status).toBe(400)
  })

  test('invalid field -> 400', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'owner_id', op: 'eq', value: '1' }] })
    expect(res.status).toBe(400)
  })

  test('between with min > max -> 400', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'base_price_vnd', op: 'between', min: 600000, max: 400000 }] })
    expect(res.status).toBe(400)
  })

  test('lt vs lte compile to different SQL operators, values always bound as params', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'base_price_vnd', op: 'lt', value: 500000 }] })
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('base_price_vnd is not null and base_price_vnd < $1')
    expect(params).toEqual([500000])

    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'base_price_vnd', op: 'lte', value: 500000 }] })
    const [sql2] = query.mock.calls[1]
    expect(sql2).toContain('base_price_vnd <= $1')
  })

  test('between is inclusive on both ends', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'base_price_vnd', op: 'between', min: 400000, max: 600000 }] })
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('base_price_vnd between $1 and $2')
    expect(params).toEqual([400000, 600000])
  })

  test('array contains_all/contains_any/contains_none compile distinct operators', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'facilities', op: 'contains_all', values: ['Toilets'] }] })
    expect(query.mock.calls[0][0]).toContain('facilities @> $1::text[]')

    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ conditions: [{ field: 'facilities', op: 'contains_none', values: ['Toilets'] }] })
    expect(query.mock.calls[1][0]).toContain('not (facilities && $1::text[])')
  })

  test('lexicalTerms are only ever bound as parameters inside plainto_tsquery, never interpolated raw', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ lexicalTerms: ["'; drop table campsites; --", 'waterfall'] })
    const [sql, params] = query.mock.calls[0]
    expect(sql).not.toContain('drop table')
    expect(sql).toContain('plainto_tsquery')
    expect(params).toEqual(["'; drop table campsites; --", 'waterfall'])
  })

  test('lexical match is description-only, name is not part of the tsvector', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ lexicalTerms: ['waterfall'] })
    const [sql] = query.mock.calls[0]
    expect(sql).toContain(`to_tsvector('simple', coalesce(description,''))`)
    expect(sql).not.toContain('coalesce(name')
  })

  test('returns campsiteId + lexicalRank from rows', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 'c1', lexical_rank: '0.5' }, { id: 'c2', lexical_rank: null }] })
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ lexicalTerms: ['waterfall'] })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ candidates: [{ campsiteId: 'c1', lexicalRank: 0.5 }, { campsiteId: 'c2', lexicalRank: null }] })
  })
})
