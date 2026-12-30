import request from 'supertest'
import { beforeEach, describe, expect, test, vi } from 'vitest'

process.env.TOOL_API_TOKEN = 'test-tool-token'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { app } = await import('../src/app.js')

beforeEach(() => query.mockReset())

const TOKEN = 'test-tool-token'
const url = () => '/internal/tools/campsites/hydrate'
const ID_A = '11111111-1111-4111-8111-111111111111'

const baseRow = {
  id: ID_A,
  name: 'K50',
  province: 'Ninh Binh',
  district: null,
  address: 'addr',
  latitude: '20.1',
  longitude: '105.9',
  category: 'lakeside',
  description: 'desc',
  area_ha: null,
  base_price_vnd: 500000,
  max_capacity: 60,
  services: [],
  is_active: true,
  owner_business_name: 'Owner',
  verification_status: 'approved',
  is_verified: true,
  review_count: 3,
  avg_rating: '4.5',
  avg_cleanliness: null,
  avg_infrastructure: null,
  facilities: ['Toilets'],
  accessibility: [],
  cover_photo_path: null,
}

describe('POST /internal/tools/campsites/hydrate', () => {
  test('no token -> 401', async () => {
    const res = await request(app).post(url()).send({ campsiteIds: [ID_A] })
    expect(res.status).toBe(401)
  })

  test('empty campsiteIds -> 400', async () => {
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ campsiteIds: [] })
    expect(res.status).toBe(400)
  })

  test('more than 100 campsiteIds -> 400', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `11111111-1111-4111-8111-${i.toString().padStart(12, '0')}`)
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ campsiteIds: ids })
    expect(res.status).toBe(400)
  })

  test('invalid operator for field -> 400', async () => {
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ campsiteIds: [ID_A], conditions: [{ field: 'facilities', op: 'between', min: 1, max: 2 }] })
    expect(res.status).toBe(400)
  })

  test('current facts + checkedAt + condition_checks (passing)', async () => {
    query.mockResolvedValueOnce({ rows: [{ ...baseRow, cond_0_passed: true, cond_0_actual: 500000 }] })
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ campsiteIds: [ID_A], conditions: [{ field: 'base_price_vnd', op: 'lte', value: 600000 }] })
    expect(res.status).toBe(200)
    expect(res.body.results).toHaveLength(1)
    const [result] = res.body.results
    expect(result.campsiteId).toBe(ID_A)
    expect(result.current).toMatchObject({ basePriceVnd: 500000, maxCapacity: 60, facilities: ['Toilets'] })
    expect(typeof result.current.checkedAt).toBe('string')
    expect(result.conditionChecks).toEqual([{ field: 'base_price_vnd', op: 'lte', passed: true, actual: 500000 }])
  })

  test('null area_ha fails a numeric condition instead of being treated as 0', async () => {
    query.mockResolvedValueOnce({ rows: [{ ...baseRow, cond_0_passed: false, cond_0_actual: null }] })
    const res = await request(app)
      .post(url())
      .set('Authorization', `Bearer ${TOKEN}`)
      .send({ campsiteIds: [ID_A], conditions: [{ field: 'area_ha', op: 'gte', value: 1 }] })
    expect(res.body.results[0].conditionChecks).toEqual([{ field: 'area_ha', op: 'gte', passed: false, actual: null }])
  })

  test('a campsite id with no matching row still appears, with current: null', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const res = await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ campsiteIds: [ID_A] })
    expect(res.status).toBe(200)
    expect(res.body.results).toEqual([{ campsiteId: ID_A, current: null, conditionChecks: [] }])
  })

  test('campsiteIds bound as a single array parameter, never interpolated', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    await request(app).post(url()).set('Authorization', `Bearer ${TOKEN}`).send({ campsiteIds: [ID_A] })
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('where id = any($1)')
    expect(params).toEqual([[ID_A]])
  })
})
