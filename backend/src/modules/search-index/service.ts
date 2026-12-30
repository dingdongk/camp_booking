import { createHash, randomUUID } from 'node:crypto'
import { env } from '../../config/env.js'
import { pool } from '../../db/pool.js'
import { log } from '../../utils/logger.js'
import { splitText } from './chunking.js'
import { indexChunksResponseSchema, type DesiredChunk } from './schemas.js'

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

type SourceRow = {
  name: string
  category: string
  area_ha: string | null
  province: string
  district: string | null
  address: string
  base_price_vnd: number
  max_capacity: number
  description: string
  listing_status: string
  owner_business_name: string | null
  verification_status: string
  is_verified: boolean
  avg_rating: string | null
  review_count: number
  facilities: string[]
  accessibility: string[]
}

async function fetchSource(campsiteId: string) {
  const { rows } = await pool.query<SourceRow>(
    `select c.name, c.category, c.area_ha, c.province, c.district, c.address,
            c.base_price_vnd, c.max_capacity, c.description, c.listing_status,
            op.business_name as owner_business_name,
            coalesce(v.status::text, 'none') as verification_status,
            coalesce(v.status = 'approved' and c.active_confirmed_at > now() - interval '3 months', false) as is_verified,
            r.avg_rating::text as avg_rating,
            coalesce(r.review_count, 0)::int as review_count,
            array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
                   where ca.campsite_id = c.id and a.kind = 'facility' order by a.name) as facilities,
            array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
                   where ca.campsite_id = c.id and a.kind = 'accessibility' order by a.name) as accessibility
       from campsites c
       left join owner_profiles op on op.user_id = c.owner_id
       left join lateral (
         select vr.status from verification_requests vr where vr.campsite_id = c.id order by vr.created_at desc limit 1
       ) v on true
       left join campsite_rating_stats r on r.campsite_id = c.id
      where c.id = $1`,
    [campsiteId],
  )
  const site = rows[0]
  if (!site) return null

  const [stayOptions, nearbyPlaces] = await Promise.all([
    pool.query<{ name: string; description: string | null; price_vnd: number }>(
      'select name, description, price_vnd from stay_options where campsite_id = $1 order by sort_order, id',
      [campsiteId],
    ),
    pool.query<{ name: string; distance_label: string }>(
      'select name, distance_label from nearby_places where campsite_id = $1 order by name, id',
      [campsiteId],
    ),
  ])

  return { site, stayOptions: stayOptions.rows, nearbyPlaces: nearbyPlaces.rows }
}

function buildDesiredChunks(source: NonNullable<Awaited<ReturnType<typeof fetchSource>>>): DesiredChunk[] {
  const { site } = source
  const chunks: Omit<DesiredChunk, 'embeddingText'>[] = []
  const push = (sectionKey: string, chunkIndex: number, content: string, segmentType: string | null = null) =>
    chunks.push({ sectionKey, chunkIndex, segmentType, content })

  for (const [i, part] of splitText(site.description.trim(), env.SEARCH_CHUNK_MAX_CHARS).entries()) {
    push('description', i, part)
  }

  return chunks.map((c) => ({ ...c, embeddingText: c.content }))
}

type ExistingChunkRow = { id: string; section_key: string; chunk_index: number; embedding_input_hash: string; indexed_hash: string | null }

type ReconcileResult = { needsIndex: string[]; removedIds: string[] }

async function reconcileRows(campsiteId: string, desired: DesiredChunk[]): Promise<ReconcileResult> {
  const { rows: existing } = await pool.query<ExistingChunkRow>(
    'select id, section_key, chunk_index, embedding_input_hash, indexed_hash from campsite_search_chunks where campsite_id = $1',
    [campsiteId],
  )
  const existingByKey = new Map(existing.map((r) => [`${r.section_key}\u0000${r.chunk_index}`, r]))
  const desiredKeys = new Set(desired.map((d) => `${d.sectionKey}\u0000${d.chunkIndex}`))
  const needsIndex: string[] = []

  for (const d of desired) {
    const key = `${d.sectionKey}\u0000${d.chunkIndex}`
    const hash = sha256(d.embeddingText)
    const current = existingByKey.get(key)
    if (!current) {
      const { rows } = await pool.query<{ id: string }>(
        `insert into campsite_search_chunks
           (campsite_id, section_key, chunk_index, segment_type, content, embedding_text, embedding_input_hash)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [campsiteId, d.sectionKey, d.chunkIndex, d.segmentType, d.content, d.embeddingText, hash],
      )
      needsIndex.push(rows[0].id)
      continue
    }
    if (current.embedding_input_hash !== hash) {
      await pool.query(
        `update campsite_search_chunks
            set segment_type = $2, content = $3, embedding_text = $4, embedding_input_hash = $5, indexed_at = null
          where id = $1`,
        [current.id, d.segmentType, d.content, d.embeddingText, hash],
      )
      needsIndex.push(current.id)
    } else if (current.indexed_hash !== current.embedding_input_hash) {
      needsIndex.push(current.id)
    }
  }

  const removedIds = existing.filter((r) => !desiredKeys.has(`${r.section_key}\u0000${r.chunk_index}`)).map((r) => r.id)
  if (removedIds.length) {
    await pool.query('delete from campsite_search_chunks where id = any($1)', [removedIds])
  }
  return { needsIndex, removedIds }
}

async function callAi(path: string, init: RequestInit & { requestId: string; itemCount?: number }): Promise<Response> {
  const { requestId, headers, itemCount, ...rest } = init
  return fetch(`${env.AI_SERVICE_URL!.replace(/\/$/, '')}${path}`, {
    ...rest,
    headers: { Authorization: `Bearer ${env.AI_SERVICE_TOKEN}`, 'Content-Type': 'application/json', 'X-Request-ID': requestId, ...headers },
    signal: AbortSignal.timeout(5000 + (itemCount ?? 1) * 3000),
  })
}

type ChunkRow = { id: string; section_key: string; chunk_index: number; segment_type: string | null; content: string; embedding_text: string; embedding_input_hash: string }

async function fetchChunkRows(ids: string[]): Promise<ChunkRow[]> {
  const { rows } = await pool.query<ChunkRow>(
    `select id, section_key, chunk_index, segment_type, content, embedding_text, embedding_input_hash
       from campsite_search_chunks where id = any($1)`,
    [ids],
  )
  return rows
}

async function sendIndexRequest(campsiteId: string, rows: ChunkRow[], requestId: string): Promise<Response> {
  return callAi('/internal/index/campsite-chunks', {
    method: 'POST',
    requestId,
    itemCount: rows.length,
    body: JSON.stringify({
      campsite_id: campsiteId,
      chunks: rows.map((r) => ({
        id: r.id,
        segment_type: r.segment_type ?? undefined,
        section_key: r.section_key,
        chunk_index: r.chunk_index,
        content: r.content,
        embedding_text: r.embedding_text,
        embedding_input_hash: r.embedding_input_hash,
      })),
    }),
  })
}

async function applyIndexResponse(response: Response, campsiteId: string, requestId: string, sentCount: number): Promise<void> {
  if (!response.ok) {
    await response.body?.cancel()
    log('warn', 'chunk_index.embed.failed', { requestId, campsiteId, errorCode: 'ai_index_failed', status: response.status })
    return
  }
  const parsed = indexChunksResponseSchema.safeParse(await response.json())
  if (!parsed.success) {
    log('warn', 'chunk_index.embed.failed', { requestId, campsiteId, errorCode: 'ai_index_invalid_response' })
    return
  }
  for (const result of parsed.data.results) {
    if (!result.indexed) {
      log('warn', 'chunk_index.chunk.failed', { requestId, campsiteId, chunkId: result.id, error: result.error ?? null })
      continue
    }
    await pool.query(
      'update campsite_search_chunks set indexed_hash = $2, indexed_at = now() where id = $1 and embedding_input_hash = $2',
      [result.id, result.hash],
    )
  }
  log('info', 'chunk_index.embed.completed', { requestId, campsiteId, sent: sentCount })
}

function buildMetadataPayload(campsiteId: string, site: SourceRow): Record<string, unknown> {
  return {
    campsite_id: campsiteId,
    province: site.province,
    district: site.district ?? undefined,
    category: site.category,
    base_price_vnd: site.base_price_vnd,
    max_capacity: site.max_capacity,
    area_ha: site.area_ha === null ? undefined : Number(site.area_ha),
    avg_rating: site.avg_rating === null ? undefined : Number(site.avg_rating),
    review_count: site.review_count,
    is_verified: site.is_verified,
    facilities: site.facilities,
    accessibility: site.accessibility,
  }
}

async function fetchCurrentChunkIds(campsiteId: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>('select id from campsite_search_chunks where campsite_id = $1', [campsiteId])
  return rows.map((r) => r.id)
}

async function pushMetadata(campsiteId: string, chunkIds: string[], metadata: Record<string, unknown>, requestId: string): Promise<void> {
  if (!chunkIds.length) return
  try {
    const response = await callAi('/internal/index/campsite-metadata', {
      method: 'POST',
      requestId,
      itemCount: chunkIds.length,
      body: JSON.stringify({ campsite_id: campsiteId, chunk_ids: chunkIds, metadata }),
    })
    await response.body?.cancel()
    if (!response.ok) log('warn', 'chunk_index.metadata.failed', { requestId, campsiteId, status: response.status })
  } catch {
    log('warn', 'chunk_index.metadata.failed', { requestId, campsiteId, errorCode: 'ai_service_unreachable' })
  }
}

async function reconcileAfterTimeout(campsiteId: string, ids: string[], requestId: string): Promise<void> {
  const statusResponse = await callAi('/internal/index/campsite-chunks/status', {
    method: 'POST',
    requestId,
    itemCount: ids.length,
    body: JSON.stringify({ ids }),
  })
  if (!statusResponse.ok) {
    log('error', 'chunk_index.reconcile.failed', { requestId, campsiteId, chunkIds: ids })
    return
  }
  const { results } = (await statusResponse.json()) as { results: { id: string; exists: boolean }[] }
  const confirmedIds = results.filter((r) => r.exists).map((r) => r.id)
  const stillMissingIds = results.filter((r) => !r.exists).map((r) => r.id)

  for (const id of confirmedIds) {
    await pool.query(`update campsite_search_chunks set indexed_hash = embedding_input_hash, indexed_at = now() where id = $1`, [id])
  }
  log('info', 'chunk_index.reconcile.completed', { requestId, campsiteId, confirmed: confirmedIds.length, stillMissing: stillMissingIds.length })

  if (stillMissingIds.length) {
    try {
      await indexChunks(campsiteId, stillMissingIds, requestId)
    } catch {
      log('error', 'chunk_index.reconcile.still_missing', { requestId, campsiteId, chunkIds: stillMissingIds })
    }
  }
}

async function indexChunks(campsiteId: string, ids: string[], requestId: string): Promise<void> {
  if (!ids.length) return
  const rows = await fetchChunkRows(ids)
  let response: Response
  try {
    response = await sendIndexRequest(campsiteId, rows, requestId)
  } catch {
    log('warn', 'chunk_index.embed.timeout', { requestId, campsiteId, chunkIds: ids })
    await reconcileAfterTimeout(campsiteId, ids, requestId)
    return
  }
  await applyIndexResponse(response, campsiteId, requestId, rows.length)
}

async function deleteChunks(ids: string[], requestId: string): Promise<void> {
  for (const id of ids) {
    try {
      const response = await callAi(`/internal/index/campsite-chunks/${id}`, { method: 'DELETE', requestId })
      await response.body?.cancel()
      if (!response.ok) log('warn', 'chunk_index.delete.failed', { requestId, chunkId: id, status: response.status })
    } catch {
      log('warn', 'chunk_index.delete.failed', { requestId, chunkId: id, errorCode: 'ai_service_unreachable' })
    }
  }
}

async function runSync(campsiteId: string, requestId: string): Promise<void> {
  const source = await fetchSource(campsiteId)
  const desired = source && source.site.listing_status === 'listed' ? buildDesiredChunks(source) : []
  const { needsIndex, removedIds } = await reconcileRows(campsiteId, desired)
  await Promise.all([indexChunks(campsiteId, needsIndex, requestId), deleteChunks(removedIds, requestId)])
  if (source) {
    const currentChunkIds = await fetchCurrentChunkIds(campsiteId)
    await pushMetadata(campsiteId, currentChunkIds, buildMetadataPayload(campsiteId, source.site), requestId)
  }
  log('info', 'chunk_index.sync.completed', { requestId, campsiteId, chunks: desired.length, reindexed: needsIndex.length, removed: removedIds.length })
}

export function syncCampsiteChunks(campsiteId: string): void {
  const requestId = randomUUID()
  if (!env.AI_SERVICE_URL || !env.AI_SERVICE_TOKEN) {
    log('warn', 'chunk_index.sync.skipped', { requestId, campsiteId, errorCode: 'ai_service_not_configured' })
    return
  }
  void runSync(campsiteId, requestId).catch(() => {
    log('warn', 'chunk_index.sync.failed', { requestId, campsiteId, errorCode: 'sync_error' })
  })
}

async function runMetadataOnlySync(campsiteId: string, requestId: string): Promise<void> {
  const source = await fetchSource(campsiteId)
  if (!source) return
  const currentChunkIds = await fetchCurrentChunkIds(campsiteId)
  await pushMetadata(campsiteId, currentChunkIds, buildMetadataPayload(campsiteId, source.site), requestId)
  log('info', 'chunk_index.metadata_sync.completed', { requestId, campsiteId, chunkCount: currentChunkIds.length })
}

export function syncCampsiteMetadata(campsiteId: string): void {
  const requestId = randomUUID()
  if (!env.AI_SERVICE_URL || !env.AI_SERVICE_TOKEN) {
    log('warn', 'chunk_index.metadata_sync.skipped', { requestId, campsiteId, errorCode: 'ai_service_not_configured' })
    return
  }
  void runMetadataOnlySync(campsiteId, requestId).catch(() => {
    log('warn', 'chunk_index.metadata_sync.failed', { requestId, campsiteId, errorCode: 'sync_error' })
  })
}

export async function reindexCampsiteChunks(campsiteId: string): Promise<void> {
  await runSync(campsiteId, randomUUID())
}

export async function previewCampsiteChunks(campsiteId: string): Promise<(DesiredChunk & { embeddingInputHash: string })[] | null> {
  const source = await fetchSource(campsiteId)
  if (!source) return null
  const desired = source.site.listing_status === 'listed' ? buildDesiredChunks(source) : []
  return desired.map((d) => ({ ...d, embeddingInputHash: sha256(d.embeddingText) }))
}
