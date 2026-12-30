import { pool } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'
import type { Condition } from './schemas.js'

const SEARCH_LIMIT = 20
const CANDIDATE_LIMIT = 50

type PublicCampsiteRow = {
  id: string
  name: string
  province: string
  district: string | null
  address: string
  latitude: string
  longitude: string
  category: string
  description: string
  area_ha: string | null
  base_price_vnd: number
  max_capacity: number
  services: string[]
  is_active: boolean
  owner_business_name: string | null
  verification_status: string
  is_verified: boolean
  review_count: number
  avg_rating: string | null
  avg_cleanliness: string | null
  avg_infrastructure: string | null
  facilities: string[]
  accessibility: string[]
  cover_photo_path: string | null
}

function toView(r: PublicCampsiteRow) {
  return {
    id: r.id,
    name: r.name,
    province: r.province,
    district: r.district,
    address: r.address,
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    category: r.category,
    description: r.description,
    areaHa: r.area_ha === null ? null : Number(r.area_ha),
    basePriceVnd: r.base_price_vnd,
    maxCapacity: r.max_capacity,
    services: r.services,
    isActive: r.is_active,
    ownerBusinessName: r.owner_business_name,
    verificationStatus: r.verification_status,
    isVerified: r.is_verified,
    reviewCount: r.review_count,
    avgRating: r.avg_rating === null ? null : Number(r.avg_rating),
    avgCleanliness: r.avg_cleanliness === null ? null : Number(r.avg_cleanliness),
    avgInfrastructure: r.avg_infrastructure === null ? null : Number(r.avg_infrastructure),
    facilities: r.facilities,
    accessibility: r.accessibility,
    coverPhotoPath: r.cover_photo_path,
  }
}

type SearchParams = {
  province?: string
  category?: string
  guests?: string
  maxPriceVnd?: string
  services?: string
  verifiedOnly?: string
  description?: string
}

export async function searchCampsites(q: SearchParams) {
  const conditions: string[] = []
  const params: unknown[] = []
  if (q.province) {
    params.push(q.province)
    conditions.push(`province = $${params.length}`)
  }
  if (q.category) {
    params.push(q.category)
    conditions.push(`category = $${params.length}`)
  }
  if (q.guests) {
    params.push(Number(q.guests))
    conditions.push(`max_capacity >= $${params.length}`)
  }
  if (q.maxPriceVnd) {
    params.push(Number(q.maxPriceVnd))
    conditions.push(`base_price_vnd <= $${params.length}`)
  }
  if (q.services) {
    params.push(q.services.split(',').map((s) => s.trim()).filter(Boolean))
    conditions.push(`services @> $${params.length}`)
  }
  if (q.verifiedOnly === 'true') conditions.push('is_verified')
  if (q.description) {
    params.push(q.description)
    conditions.push(`to_tsvector('simple', coalesce(description,'')) @@ plainto_tsquery('simple', $${params.length})`)
  }

  const where = conditions.length ? `where ${conditions.join(' and ')}` : ''
  const { rows } = await pool.query<PublicCampsiteRow>(
    `select * from public_campsites ${where} order by is_verified desc, review_count desc limit ${SEARCH_LIMIT}`,
    params,
  )
  return rows.map(toView)
}

type ResolvedChunkRow = {
  id: string
  campsite_id: string
  segment_type: string | null
  section_key: string
  chunk_index: number
  content: string
  embedding_text: string
  campsite_name: string
}

export async function resolveCampsiteChunks(ids: string[]) {
  const { rows } = await pool.query<ResolvedChunkRow>(
    `select s.id, s.campsite_id, s.segment_type, s.section_key, s.chunk_index, s.content, s.embedding_text,
            c.name as campsite_name
       from campsite_search_chunks s
       join campsites c on c.id = s.campsite_id
      where s.id = any($1)
        and s.indexed_at is not null
        and s.indexed_hash = s.embedding_input_hash
        and c.listing_status = 'listed'`,
    [ids],
  )
  return {
    chunks: rows.map((r) => ({
      id: r.id,
      campsiteId: r.campsite_id,
      segmentType: r.segment_type,
      sectionKey: r.section_key,
      chunkIndex: r.chunk_index,
      content: r.content,
      embeddingText: r.embedding_text,
      campsiteName: r.campsite_name,
    })),
  }
}

const NUMERIC_OP_SYMBOL: Record<string, string> = { eq: '=', lt: '<', lte: '<=', gt: '>', gte: '>=' }

function compileCondition(condition: Condition, params: unknown[]): { passedSql: string; actualSql: string } {
  switch (condition.field) {
    case 'base_price_vnd':
    case 'max_capacity':
    case 'area_ha':
    case 'avg_rating':
    case 'review_count': {
      const column = condition.field
      if (condition.op === 'between') {
        params.push(condition.min, condition.max)
        return { passedSql: `${column} is not null and ${column} between $${params.length - 1} and $${params.length}`, actualSql: column }
      }
      params.push(condition.value)
      return { passedSql: `${column} is not null and ${column} ${NUMERIC_OP_SYMBOL[condition.op]} $${params.length}`, actualSql: column }
    }
    case 'province':
    case 'district':
    case 'category': {
      const column = condition.field
      if (condition.op === 'eq') {
        params.push(condition.value)
        return { passedSql: `${column} = $${params.length}`, actualSql: column }
      }
      params.push(condition.values)
      return { passedSql: `${column} = any($${params.length})`, actualSql: column }
    }
    case 'facilities':
    case 'accessibility': {
      const column = condition.field
      params.push(condition.values)
      const op =
        condition.op === 'contains_all' ? `${column} @> $${params.length}::text[]`
        : condition.op === 'contains_any' ? `${column} && $${params.length}::text[]`
        : `not (${column} && $${params.length}::text[])`
      return { passedSql: op, actualSql: column }
    }
    case 'is_verified':
      params.push(condition.value)
      return { passedSql: `is_verified = $${params.length}`, actualSql: 'is_verified' }
  }
}

export async function searchCandidates(body: { lexicalTerms?: string[]; conditions?: Condition[] }) {
  const params: unknown[] = []
  const where: string[] = []
  let rankSql = 'null'
  let headlineSql = 'null'

  if (body.lexicalTerms?.length) {
    const queryParts = body.lexicalTerms.map((term) => {
      params.push(term)
      return `plainto_tsquery('simple', $${params.length})`
    })
    const combined = `(${queryParts.join(' || ')})`
    const vector = `to_tsvector('simple', coalesce(description,''))`
    where.push(`${vector} @@ ${combined}`)
    rankSql = `ts_rank(${vector}, ${combined})`
    headlineSql = `ts_headline('simple', coalesce(description,''), ${combined})`
  }

  for (const condition of body.conditions ?? []) {
    where.push(compileCondition(condition, params).passedSql)
  }

  const whereSql = where.length ? `where ${where.join(' and ')}` : ''
  const orderSql = body.lexicalTerms?.length ? `${rankSql} desc` : 'is_verified desc, review_count desc'
  const { rows } = await pool.query<{ id: string; name: string; lexical_rank: string | null; matched_text: string | null }>(
    `select id, name, ${rankSql} as lexical_rank, ${headlineSql} as matched_text from public_campsites ${whereSql} order by ${orderSql} limit ${CANDIDATE_LIMIT}`,
    params,
  )
  return {
    candidates: rows.map((r) => ({
      campsiteId: r.id,
      lexicalRank: r.lexical_rank === null ? null : Number(r.lexical_rank),
      name: r.name,
      matchedText: r.matched_text,
    })),
  }
}

export async function hydrateCampsites(campsiteIds: string[], conditions: Condition[] = []) {
  const params: unknown[] = [campsiteIds]
  const selectParts = conditions.map((condition, i) => {
    const { passedSql, actualSql } = compileCondition(condition, params)
    return `(${passedSql}) as cond_${i}_passed, (${actualSql}) as cond_${i}_actual`
  })
  const select = ['*', ...selectParts].join(', ')
  const { rows } = await pool.query<PublicCampsiteRow & Record<string, unknown>>(
    `select ${select} from public_campsites where id = any($1)`,
    params,
  )
  const checkedAt = new Date().toISOString()
  const byId = new Map(rows.map((r) => [r.id, r]))
  return {
    results: campsiteIds.map((id) => {
      const row = byId.get(id)
      if (!row) return { campsiteId: id, current: null, conditionChecks: [] }
      return {
        campsiteId: id,
        current: { ...toView(row), checkedAt },
        conditionChecks: conditions.map((condition, i) => ({
          field: condition.field,
          op: condition.op,
          passed: Boolean(row[`cond_${i}_passed`]),
          actual: row[`cond_${i}_actual`] ?? null,
        })),
      }
    }),
  }
}

export async function getCampsite(id: string) {
  const { rows } = await pool.query<PublicCampsiteRow>('select * from public_campsites where id = $1', [id])
  if (!rows[0]) throw httpError(404, 'not_found', 'Campsite not found.')
  return toView(rows[0])
}

type AvailabilityRow = { day: Date; capacity: number; booked: number; remaining: number; is_closed: boolean }

export async function getAvailability(id: string, from: string, to: string) {
  const { rows: exists } = await pool.query('select 1 from public_campsites where id = $1', [id])
  if (!exists[0]) throw httpError(404, 'not_found', 'Campsite not found.')

  const { rows } = await pool.query<AvailabilityRow>('select * from campsite_availability($1, $2, $3)', [id, from, to])
  return rows.map((r) => ({
    day: r.day.toISOString().slice(0, 10),
    capacity: r.capacity,
    booked: r.booked,
    remaining: r.remaining,
    isClosed: r.is_closed,
  }))
}
