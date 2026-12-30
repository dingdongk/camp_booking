import { beforeEach, describe, expect, test, vi } from 'vitest'

const { poolQuery, connect } = vi.hoisted(() => ({ poolQuery: vi.fn(), connect: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query: poolQuery, connect } }))

const { syncCampsiteMetadata } = vi.hoisted(() => ({ syncCampsiteMetadata: vi.fn() }))
vi.mock('../src/modules/search-index/service.js', () => ({ syncCampsiteMetadata }))

const { createReview, updateReview, deleteReview } = await import('../src/modules/community/reviews.service.js')

type Handler = (params: unknown[]) => { rows: unknown[]; rowCount?: number }

function fakeClient(handlers: [string, Handler][]) {
  const base: [string, Handler][] = [
    ['begin', () => ({ rows: [], rowCount: 0 })],
    ['commit', () => ({ rows: [], rowCount: 0 })],
    ['rollback', () => ({ rows: [], rowCount: 0 })],
    ['set local role', () => ({ rows: [], rowCount: 0 })],
    ['select set_config', () => ({ rows: [], rowCount: 0 })],
  ]
  const query = vi.fn((sql: string, params: unknown[] = []) => {
    for (const [match, handler] of [...handlers, ...base]) {
      if (sql.includes(match)) return Promise.resolve(handler(params))
    }
    return Promise.resolve({ rows: [], rowCount: 0 })
  })
  return { query, release: vi.fn() }
}

beforeEach(() => {
  syncCampsiteMetadata.mockReset()
  poolQuery.mockReset()
  connect.mockReset()
})

describe('createReview', () => {
  test('syncs campsite metadata after a successful review insert', async () => {
    connect.mockResolvedValue(fakeClient([
      ['select campsite_id, status, checked_out_at from bookings', () => ({ rows: [{ campsite_id: 'site-1', status: 'completed', checked_out_at: new Date() }] })],
      ['insert into reviews', () => ({ rows: [{ id: 'review-1' }] })],
    ]))
    const result = await createReview('camper-1', { bookingId: 'booking-1', rating: 5, cleanliness: 5, infrastructure: 5, body: 'Great stay, highly recommend it.' })
    expect(result).toEqual({ id: 'review-1' })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-1')
  })

  test('does not sync metadata when the booking is not completed', async () => {
    connect.mockResolvedValue(fakeClient([
      ['select campsite_id, status, checked_out_at from bookings', () => ({ rows: [{ campsite_id: 'site-1', status: 'confirmed', checked_out_at: null }] })],
    ]))
    await expect(createReview('camper-1', { bookingId: 'booking-1', rating: 5, cleanliness: 5, infrastructure: 5, body: 'Great stay, highly recommend it.' })).rejects.toThrow()
    expect(syncCampsiteMetadata).not.toHaveBeenCalled()
  })
})

describe('updateReview', () => {
  test('syncs campsite metadata after a successful edit', async () => {
    connect.mockResolvedValue(fakeClient([
      ['select campsite_id, created_at from reviews', () => ({ rows: [{ campsite_id: 'site-2', created_at: new Date() }] })],
      ['update reviews set rating', () => ({ rows: [], rowCount: 1 })],
    ]))
    const result = await updateReview('camper-1', 'review-1', { rating: 4, cleanliness: 4, infrastructure: 4, body: 'Updated review text here.' })
    expect(result).toEqual({ ok: true })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-2')
  })

  test('does not sync metadata when the review is not found', async () => {
    connect.mockResolvedValue(fakeClient([
      ['select campsite_id, created_at from reviews', () => ({ rows: [] })],
    ]))
    await expect(updateReview('camper-1', 'review-1', { rating: 4, cleanliness: 4, infrastructure: 4, body: 'Updated review text here.' })).rejects.toThrow()
    expect(syncCampsiteMetadata).not.toHaveBeenCalled()
  })
})

describe('deleteReview', () => {
  test('syncs campsite metadata after a successful soft-delete', async () => {
    connect.mockResolvedValue(fakeClient([
      [`update reviews set status = 'deleted'`, () => ({ rows: [{ campsite_id: 'site-3' }], rowCount: 1 })],
    ]))
    const result = await deleteReview('camper-1', 'review-1')
    expect(result).toEqual({ ok: true })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-3')
  })

  test('does not sync metadata when nothing was deleted', async () => {
    connect.mockResolvedValue(fakeClient([
      [`update reviews set status = 'deleted'`, () => ({ rows: [], rowCount: 0 })],
    ]))
    await expect(deleteReview('camper-1', 'review-1')).rejects.toThrow()
    expect(syncCampsiteMetadata).not.toHaveBeenCalled()
  })
})
