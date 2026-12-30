import { beforeEach, describe, expect, test, vi } from 'vitest'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { syncCampsiteMetadata } = vi.hoisted(() => ({ syncCampsiteMetadata: vi.fn() }))
vi.mock('../src/modules/search-index/service.js', () => ({ syncCampsiteMetadata }))

const { moderateReview } = await import('../src/modules/admin/reviews.service.js')

const VERSION = '2026-01-01T00:00:00.000Z'

beforeEach(() => {
  query.mockReset()
  syncCampsiteMetadata.mockReset()
})

describe('moderateReview', () => {
  test('syncs campsite metadata after a successful hide', async () => {
    query.mockResolvedValueOnce({ rows: [{ campsite_id: 'site-1' }], rowCount: 1 })
    await moderateReview('admin-1', 'review-1', { action: 'hide', version: VERSION })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-1')
  })

  test('syncs campsite metadata after a successful restore', async () => {
    query.mockResolvedValueOnce({ rows: [{ campsite_id: 'site-2' }], rowCount: 1 })
    await moderateReview('admin-1', 'review-1', { action: 'restore', version: VERSION })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-2')
  })

  test('syncs campsite metadata after a successful dismiss_flag', async () => {
    query.mockResolvedValueOnce({ rows: [{ campsite_id: 'site-3' }], rowCount: 1 })
    await moderateReview('admin-1', 'review-1', { action: 'dismiss_flag', version: VERSION })
    expect(syncCampsiteMetadata).toHaveBeenCalledWith('site-3')
  })

  test('does not sync metadata when the review has already changed (409)', async () => {
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 })
    query.mockResolvedValueOnce({ rows: [{ exists: 1 }], rowCount: 1 })
    await expect(moderateReview('admin-1', 'review-1', { action: 'hide', version: VERSION })).rejects.toThrow()
    expect(syncCampsiteMetadata).not.toHaveBeenCalled()
  })

  test('does not sync metadata when the review does not exist (404)', async () => {
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 })
    query.mockResolvedValueOnce({ rows: [], rowCount: 0 })
    await expect(moderateReview('admin-1', 'review-1', { action: 'hide', version: VERSION })).rejects.toThrow()
    expect(syncCampsiteMetadata).not.toHaveBeenCalled()
  })
})
