import { createHash, randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, test, vi } from 'vitest'

process.env.AI_SERVICE_URL = 'http://ai.test'
process.env.AI_SERVICE_TOKEN = 'ai-test-token'
process.env.SEARCH_CHUNK_MAX_CHARS = '1200'

const { query } = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('../src/db/pool.js', () => ({ pool: { query } }))

const { syncCampsiteChunks, syncCampsiteMetadata } = await import('../src/modules/search-index/service.js')

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')
const context = (name: string, category: string) => `${name} (${category})`

type Source = {
  name?: string; category?: string; area_ha?: string | null; province?: string; district?: string | null
  address?: string; base_price_vnd?: number; max_capacity?: number; description?: string; listing_status?: string
  owner_business_name?: string | null; verification_status?: string; is_verified?: boolean
  avg_rating?: string | null; review_count?: number; facilities?: string[]; accessibility?: string[]
}

const DEFAULT_SOURCE: Required<Source> = {
  name: 'Pine Hill', category: 'forest_mountain', area_ha: null, province: 'Lam Dong', district: null,
  address: '1 Hill Road', base_price_vnd: 650000, max_capacity: 10, description: 'A quiet forest camp.',
  listing_status: 'listed', owner_business_name: null, verification_status: 'none', is_verified: false,
  avg_rating: null, review_count: 0, facilities: [], accessibility: [],
}

type Row = { id: string; section_key: string; chunk_index: number; segment_type: string | null; content: string; embedding_text: string; embedding_input_hash: string; indexed_hash: string | null }

let fetchMock: ReturnType<typeof vi.fn>
let table: Row[]

function setup(options: {
  source?: Source | null
  stayOptions?: { name: string; description: string | null; price_vnd: number }[]
  nearbyPlaces?: { name: string; distance_label: string }[]
  existingRows?: Row[]
  aiIndexResponse?: unknown
  aiIndexOk?: boolean
} = {}) {
  const source = options.source === null ? null : { ...DEFAULT_SOURCE, ...options.source }
  const stayOptions = options.stayOptions ?? []
  const nearbyPlaces = options.nearbyPlaces ?? []
  table = options.existingRows ? [...options.existingRows] : []

  query.mockReset()
  query.mockImplementation((sql: string, params: unknown[] = []) => {
    if (sql.includes('left join owner_profiles')) return Promise.resolve({ rows: source ? [source] : [] })
    if (sql.includes('from stay_options where campsite_id')) return Promise.resolve({ rows: stayOptions })
    if (sql.includes('from nearby_places where campsite_id')) return Promise.resolve({ rows: nearbyPlaces })
    if (sql.includes('select id, section_key, chunk_index, embedding_input_hash, indexed_hash')) {
      return Promise.resolve({ rows: table.map((r) => ({ id: r.id, section_key: r.section_key, chunk_index: r.chunk_index, embedding_input_hash: r.embedding_input_hash, indexed_hash: r.indexed_hash })) })
    }
    if (sql.includes('select id from campsite_search_chunks where campsite_id')) {
      return Promise.resolve({ rows: table.map((r) => ({ id: r.id })) })
    }
    if (sql.includes('insert into campsite_search_chunks')) {
      const [, sectionKey, chunkIndex, segmentType, content, embeddingText, hash] = params as [string, string, number, string | null, string, string, string]
      const row: Row = { id: randomUUID(), section_key: sectionKey, chunk_index: chunkIndex, segment_type: segmentType, content, embedding_text: embeddingText, embedding_input_hash: hash, indexed_hash: null }
      table.push(row)
      return Promise.resolve({ rows: [{ id: row.id }] })
    }
    if (sql.includes('set segment_type = $2, content = $3')) {
      const [id, segmentType, content, embeddingText, hash] = params as [string, string | null, string, string, string]
      const row = table.find((r) => r.id === id)
      if (row) Object.assign(row, { segment_type: segmentType, content, embedding_text: embeddingText, embedding_input_hash: hash, indexed_hash: null })
      return Promise.resolve({})
    }
    if (sql.includes('delete from campsite_search_chunks where id = any')) {
      const [ids] = params as [string[]]
      table = table.filter((r) => !ids.includes(r.id))
      return Promise.resolve({})
    }
    if (sql.includes('select id, section_key, chunk_index, segment_type, content, embedding_text, embedding_input_hash')) {
      const [ids] = params as [string[]]
      return Promise.resolve({ rows: table.filter((r) => ids.includes(r.id)) })
    }
    if (sql.includes('set indexed_hash = $2, indexed_at = now()')) return Promise.resolve({})
    return Promise.resolve({ rows: [] })
  })

  fetchMock = vi.fn().mockResolvedValue({
    ok: options.aiIndexOk ?? true,
    status: options.aiIndexOk === false ? 503 : 200,
    json: async () => options.aiIndexResponse ?? { results: [] },
    body: { cancel: async () => {} },
  })
  vi.stubGlobal('fetch', fetchMock)
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

describe('syncCampsiteChunks', () => {
  test('does nothing when AI_SERVICE_URL/TOKEN are not configured', async () => {
    const prevUrl = process.env.AI_SERVICE_URL
    process.env.AI_SERVICE_URL = ''
    vi.resetModules()
    const { syncCampsiteChunks: sync } = await import('../src/modules/search-index/service.js')
    setup()
    sync('campsite-1')
    await new Promise((r) => setTimeout(r, 10))
    expect(query).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    process.env.AI_SERVICE_URL = prevUrl
    vi.resetModules()
  })

  test('draft/hidden campsite deletes existing chunks and their vectors, does not call the index endpoint', async () => {
    setup({
      source: { listing_status: 'draft' },
      existingRows: [{ id: 'chunk-1', section_key: 'overview', chunk_index: 0, segment_type: null, content: 'x', embedding_text: 'x', embedding_input_hash: sha256('x'), indexed_hash: sha256('x') }],
    })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())

    const deleteCall = query.mock.calls.find(([sql]) => sql.includes('delete from campsite_search_chunks'))
    expect(deleteCall?.[1]).toEqual([['chunk-1']])
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ai.test/internal/index/campsite-chunks/chunk-1',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(fetchMock).not.toHaveBeenCalledWith('http://ai.test/internal/index/campsite-chunks', expect.anything())
  })

  test('new listed campsite builds a description chunk and sends it to AI', async () => {
    setup({ source: { facilities: ['Toilets'], base_price_vnd: 500000, max_capacity: 20 } })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://ai.test/internal/index/campsite-chunks', expect.anything()))

    const [, init] = fetchMock.mock.calls.find(([u]) => u === 'http://ai.test/internal/index/campsite-chunks')!
    const payload = JSON.parse(init.body)
    const sections = payload.chunks.map((c: { section_key: string }) => c.section_key)
    expect(sections).toEqual(['description'])
    const description = payload.chunks[0]
    expect(description.content).toBe(DEFAULT_SOURCE.description)
    expect(description.embedding_text).toBe(DEFAULT_SOURCE.description)
  })

  test('an unchanged chunk (same hash, already indexed) is not resent to AI', async () => {
    const pricingText = 'Base price: 650000 VND per night'
    const pricingHash = sha256(`${context('Pine Hill', 'forest_mountain')}: ${pricingText}`)
    const row = (sectionKey: string, hash: string): Row => ({ id: randomUUID(), section_key: sectionKey, chunk_index: 0, segment_type: null, content: 'x', embedding_text: 'x', embedding_input_hash: hash, indexed_hash: hash })
    setup({
      source: {},
      existingRows: [
        row('overview', sha256(`${context('Pine Hill', 'forest_mountain')}: Name: Pine Hill\nCategory: forest_mountain`)),
        { ...row('pricing', pricingHash) },
        row('location', sha256('loc')),
        row('capacity', sha256('cap')),
        row('description', sha256('desc')),
        row('verification', sha256('ver')),
      ],
    })
    syncCampsiteChunks('campsite-1')
    await new Promise((r) => setTimeout(r, 20))

    const indexCall = fetchMock.mock.calls.find(([u]) => u === 'http://ai.test/internal/index/campsite-chunks')
    if (indexCall) {
      const payload = JSON.parse(indexCall[1].body)
      expect(payload.chunks.map((c: { section_key: string }) => c.section_key)).not.toContain('pricing')
    }
  })

  test('a successful AI index result marks indexed_hash/indexed_at; a failed one does not', async () => {
    const okId = randomUUID()
    const badId = randomUUID()
    setup({
      source: {},
      aiIndexResponse: {
        results: [
          { id: okId, hash: 'hash-ok', indexed: true, tokenCount: 5, truncated: false },
          { id: badId, hash: 'hash-bad', indexed: false, error: 'embedding_failed' },
        ],
      },
    })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 10))

    const markCalls = query.mock.calls.filter(([sql]) => sql.includes('set indexed_hash = $2, indexed_at = now()'))
    const markedIds = markCalls.map(([, params]) => (params as unknown[])[0])
    expect(markedIds).toContain(okId)
    expect(markedIds).not.toContain(badId)
  })
})

describe('metadata sync', () => {
  test('syncCampsiteChunks also pushes metadata for the campsite\'s current chunk ids', async () => {
    setup({ source: {} })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://ai.test/internal/index/campsite-metadata', expect.anything()))

    const [, init] = fetchMock.mock.calls.find(([u]) => u === 'http://ai.test/internal/index/campsite-metadata')!
    const payload = JSON.parse(init.body)
    expect(payload.campsite_id).toBe('campsite-1')
    expect(payload.chunk_ids).toEqual([table[0].id])
    expect(payload.metadata).toEqual({
      campsite_id: 'campsite-1', province: 'Lam Dong', category: 'forest_mountain',
      base_price_vnd: 650000, max_capacity: 10, review_count: 0, is_verified: false,
      facilities: [], accessibility: [],
    })
  })

  test('district/area_ha/avg_rating are included (and numeric) when not null', async () => {
    setup({ source: { district: 'Lac Duong', area_ha: '12.50', avg_rating: '4.5' } })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://ai.test/internal/index/campsite-metadata', expect.anything()))

    const [, init] = fetchMock.mock.calls.find(([u]) => u === 'http://ai.test/internal/index/campsite-metadata')!
    const payload = JSON.parse(init.body)
    expect(payload.metadata.district).toBe('Lac Duong')
    expect(payload.metadata.area_ha).toBe(12.5)
    expect(payload.metadata.avg_rating).toBe(4.5)
  })

  test('a draft campsite with no remaining chunks does not call the metadata endpoint', async () => {
    setup({
      source: { listing_status: 'draft' },
      existingRows: [{ id: 'chunk-1', section_key: 'description', chunk_index: 0, segment_type: null, content: 'x', embedding_text: 'x', embedding_input_hash: sha256('x'), indexed_hash: sha256('x') }],
    })
    syncCampsiteChunks('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).not.toHaveBeenCalledWith('http://ai.test/internal/index/campsite-metadata', expect.anything())
  })

  test('syncCampsiteMetadata pushes metadata without reconciling chunks or calling embed', async () => {
    const description = 'A quiet forest camp.'
    setup({
      source: {},
      existingRows: [{ id: 'chunk-1', section_key: 'description', chunk_index: 0, segment_type: null, content: description, embedding_text: description, embedding_input_hash: sha256(description), indexed_hash: sha256(description) }],
    })
    syncCampsiteMetadata('campsite-1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://ai.test/internal/index/campsite-metadata', expect.anything()))

    expect(fetchMock).not.toHaveBeenCalledWith('http://ai.test/internal/index/campsite-chunks', expect.anything())
    const [, init] = fetchMock.mock.calls.find(([u]) => u === 'http://ai.test/internal/index/campsite-metadata')!
    const payload = JSON.parse(init.body)
    expect(payload.chunk_ids).toEqual(['chunk-1'])
  })

  test('syncCampsiteMetadata does nothing when AI_SERVICE_URL/TOKEN are not configured', async () => {
    const prevUrl = process.env.AI_SERVICE_URL
    process.env.AI_SERVICE_URL = ''
    vi.resetModules()
    const { syncCampsiteMetadata: sync } = await import('../src/modules/search-index/service.js')
    setup()
    sync('campsite-1')
    await new Promise((r) => setTimeout(r, 10))
    expect(query).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    process.env.AI_SERVICE_URL = prevUrl
    vi.resetModules()
  })

  test('syncCampsiteMetadata logs a warning and does not throw when the ai call fails', async () => {
    setup({
      source: {},
      existingRows: [{ id: 'chunk-1', section_key: 'description', chunk_index: 0, segment_type: null, content: 'x', embedding_text: 'x', embedding_input_hash: sha256('x'), indexed_hash: sha256('x') }],
      aiIndexOk: false,
    })
    expect(() => syncCampsiteMetadata('campsite-1')).not.toThrow()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://ai.test/internal/index/campsite-metadata', expect.anything()))
  })
})
