import { pool } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'

// These queries only ever touch public_campsites / campsite_availability() - the AI never
// gets bookings, profiles or chat data (BR-AI-02).
const SEARCH_LIMIT = 20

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
