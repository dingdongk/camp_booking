import * as storage from '../../db/storage.js'
import { pool } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'

const PHOTO_BUCKET = 'campsite-photos'

export type PublicCampsiteRow = {
  id: string
  name: string
  province: string
  district: string | null
  address: string
  latitude: number | string
  longitude: number | string
  category: string
  description: string
  area_ha: number | string | null
  base_price_vnd: number
  max_capacity: number
  services: string[]
  is_active: boolean
  owner_business_name: string | null
  verification_status: 'approved' | 'pending' | 'rejected' | 'none'
  is_verified: boolean
  review_count: number
  avg_rating: number | string | null
  avg_cleanliness: number | string | null
  avg_infrastructure: number | string | null
  facilities: string[]
  accessibility: string[]
  cover_photo_path: string | null
  places_left: number
  created_at?: Date
}

function monthYear(value: Date | string | null | undefined): string {
  if (!value) return ''
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  })
}

function photoUrl(path: string | null): string[] {
  return path ? [storage.publicUrl(PHOTO_BUCKET, path)] : []
}

export function toSummary(c: PublicCampsiteRow) {
  return {
    id: c.id,
    name: c.name,
    prov: c.province,
    addr: c.address,
    ownerId: '',
    owner: c.owner_business_name ?? 'Campsite host',
    price: Number(c.base_price_vnd),
    cap: Number(c.max_capacity),
    rating: Number(c.avg_rating ?? 0),
    nrev: Number(c.review_count ?? 0),
    clean: Number(c.avg_cleanliness ?? 0),
    infra: Number(c.avg_infrastructure ?? 0),
    ver: c.verification_status,
    listing: 'listed' as const,
    active: c.is_active,
    cat: c.category,
    area: c.area_ha === null ? 'Not specified' : `${Number(c.area_ha)} ha`,
    hue: '#2F5D3A',
    photos: photoUrl(c.cover_photo_path).map((url) => ({ url, isCover: true })),
    since: monthYear(c.created_at),
    desc: c.description,
    fac: c.facilities ?? [],
    srv: c.services ?? [],
    acc: c.accessibility ?? [],
    lat: Number(c.latitude),
    lng: Number(c.longitude),
    district: c.district ?? '',
    zoom: 12,
    near: [] as string[],
    stay: [] as [string, string, number][],
    placesLeft: Number(c.places_left),
  }
}

export const publicCampsiteSelect = `
  select pc.*,
         c.created_at,
         case
           when coalesce(i.is_closed, false) then 0
           else greatest(coalesce(i.capacity, pc.max_capacity) - coalesce(i.booked, 0), 0)
         end as places_left
    from public_campsites pc
    join campsites c on c.id = pc.id
    left join campsite_day_inventory i
      on i.campsite_id = pc.id and i.day = vn_today()
`

export async function getFilterOptions() {
  const [provinceRows, facilityRows, accessibilityRows, categoryRows] = await Promise.all([
    pool.query<{ value: string }>(
      `select distinct province as value
         from public_campsites
        order by province`,
    ),
    pool.query<{ value: string }>(
      `select distinct unnest(facilities) as value
         from public_campsites
        order by value`,
    ),
    pool.query<{ value: string }>(
      `select distinct unnest(accessibility) as value
         from public_campsites
        order by value`,
    ),
    pool.query<{ value: string }>(
      `select distinct category::text as value
         from public_campsites
        order by value`,
    ),
  ])

  return {
    provinces: provinceRows.rows.map((r) => r.value),
    facilities: facilityRows.rows.map((r) => r.value),
    accessibility: accessibilityRows.rows.map((r) => r.value),
    categories: categoryRows.rows.map((r) => r.value),
  }
}

type CampsiteSearchFilters = {
  from?: string
  to?: string
  guests?: string
  province?: string
  keyword?: string
  minPrice?: string
  maxPrice?: string
  minRating?: string
  minCapacity?: string
  category?: string
  verification?: string
  facilities?: string
  accessibility?: string
  sort?: string
}

export async function listCampsites(q: CampsiteSearchFilters = {}) {
  const from = q.from ?? ''
  const to = q.to ?? ''
  const guests = Number(q.guests ?? 1)

  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }

  if (!validDate(from) || !validDate(to) || to <= from) {
    throw httpError(400, 'invalid_input', 'Check-in and check-out must be valid dates, with check-out after check-in.')
  }

  const nights = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000

  if (nights > 366) {
    throw httpError(400, 'invalid_input', 'A stay cannot exceed 366 nights.')
  }

  if (!Number.isInteger(guests) || guests < 1 || guests > 60) {
    throw httpError(400, 'invalid_input', 'Guests must be between 1 and 60.')
  }

  const conditions: string[] = []
  const params: unknown[] = [from, to, guests]

  conditions.push(`
    not exists (
      select 1
        from campsite_availability(pc.id, $1::date, $2::date) a
       where a.remaining < $3 or a.is_closed
    )
  `)

  const add = (value: unknown) => {
    params.push(value)
    return `$${params.length}`
  }

  if (q.province && q.province !== 'all') {
    conditions.push(`pc.province = ${add(q.province)}`)
  }

  if (q.keyword?.trim()) {
    const term = add(`%${q.keyword.trim()}%`)
    conditions.push(`(
      pc.name ilike ${term}
      or pc.province ilike ${term}
      or coalesce(pc.district, '') ilike ${term}
      or pc.address ilike ${term}
      or pc.description ilike ${term}
      or array_to_string(pc.facilities, ' ') ilike ${term}
      or array_to_string(pc.services, ' ') ilike ${term}
    )`)
  }

  const numericFilters = [
    ['minPrice', 'pc.base_price_vnd >='],
    ['maxPrice', 'pc.base_price_vnd <='],
    ['minRating', 'coalesce(pc.avg_rating, 0) >='],
    ['minCapacity', 'pc.max_capacity >='],
  ] as const

  for (const [key, expression] of numericFilters) {
    const raw = q[key]
    if (raw === undefined || raw === '') continue

    const value = Number(raw)
    if (!Number.isFinite(value) || value < 0) {
      throw httpError(400, 'invalid_input', `Invalid ${key} filter.`)
    }

    conditions.push(`${expression} ${add(value)}`)
  }

  if (q.category && q.category !== 'all') {
    conditions.push(`pc.category::text = ${add(q.category)}`)
  }

  if (q.verification === 'unverified') {
    conditions.push("pc.verification_status <> 'approved'")
  } else if (q.verification && q.verification !== 'all') {
    if (!['approved', 'pending', 'rejected', 'none'].includes(q.verification)) {
      throw httpError(400, 'invalid_input', 'Invalid verification filter.')
    }
    conditions.push(`pc.verification_status = ${add(q.verification)}`)
  }

  for (const [key, column] of [
    ['facilities', 'pc.facilities'],
    ['accessibility', 'pc.accessibility'],
  ] as const) {
    const raw = q[key]
    if (!raw) continue

    const values = raw.split(',').map((value) => value.trim()).filter(Boolean)
    if (values.length > 20) {
      throw httpError(400, 'invalid_input', 'Too many selected filters.')
    }

    if (values.length) {
      conditions.push(`${column} @> ${add(values)}::text[]`)
    }
  }

  const sortOptions: Record<string, string> = {
    rel: 'coalesce(pc.avg_rating, 0) desc, pc.review_count desc, pc.name',
    plo: 'pc.base_price_vnd asc, pc.name',
    phi: 'pc.base_price_vnd desc, pc.name',
    rate: 'coalesce(pc.avg_rating, 0) desc, pc.review_count desc',
    cap: 'pc.max_capacity desc, pc.name',
  }

  const sort = sortOptions[q.sort ?? 'rel']
  if (!sort) {
    throw httpError(400, 'invalid_input', 'Invalid sort option.')
  }

  const { rows } = await pool.query<PublicCampsiteRow>(
    `${publicCampsiteSelect}
      where ${conditions.join(' and ')}
      order by ${sort}`,
    params,
  )

  return rows.map(toSummary)
}

export async function getHome() {
  const [campsites, destinationRows, testimonialRows, countRows] = await Promise.all([
    pool.query<PublicCampsiteRow>(
      `${publicCampsiteSelect}
        order by coalesce(pc.avg_rating, 0) desc, pc.review_count desc
        limit 12`,
    ),
    pool.query<{ name: string; count: number; photo_paths: string[] }>(
      `select pc.province as name, count(*)::int as count,
              array(
                select photo.storage_path
                  from campsite_photos photo
                  join public_campsites site on site.id = photo.campsite_id
                 where site.province = pc.province
                   and nullif(photo.storage_path, '') is not null
                 order by photo.is_cover desc, photo.created_at desc, photo.id
                 limit 8
              ) as photo_paths
         from public_campsites pc
        group by pc.province
        order by count desc, pc.province
        limit 8`,
    ),
    pool.query<{
      id: string
      booking_id: string
      campsite_id: string
      author_id: string
      rating: number
      cleanliness: number
      infrastructure: number
      date: string
      status: 'visible'
      is_flagged: boolean
      body: string
      author: string
      site_name: string
    }>(
      `select r.id, r.booking_id, r.campsite_id, r.author_id,
              r.rating, r.cleanliness, r.infrastructure,
              r.created_at::date::text as date,
              r.status, r.is_flagged, r.body,
              p.full_name as author,
              c.name as site_name
         from reviews r
         join profiles p on p.id = r.author_id
         join public_campsites c on c.id = r.campsite_id
        where r.status = 'visible'
        order by r.created_at desc
        limit 6`,
    ),
    pool.query<{ site_count: number; province_count: number }>(
      `select count(*)::int as site_count,
              count(distinct province)::int as province_count
         from public_campsites`,
    ),
  ])

  const sites = campsites.rows.map(toSummary)
  const counts = countRows.rows[0] ?? { site_count: 0, province_count: 0 }

  return {
    featured: sites.slice(0, 6),
    recommended: sites.slice(6, 12),
    destinations: destinationRows.rows.map((destination) => ({
      name: destination.name,
      count: destination.count,
      photoUrl: destination.photo_paths[0] ? storage.publicUrl(PHOTO_BUCKET, destination.photo_paths[0]) : null,
      photoUrls: [...new Set(destination.photo_paths)].map((path) => storage.publicUrl(PHOTO_BUCKET, path)),
    })),
    testimonials: testimonialRows.rows.map((r) => ({
      id: r.id,
      bookingId: r.booking_id,
      siteId: r.campsite_id,
      userId: r.author_id,
      rating: r.rating,
      clean: r.cleanliness,
      infra: r.infrastructure,
      date: r.date,
      status: r.status,
      flagged: r.is_flagged,
      text: r.body,
      author: r.author,
      siteName: r.site_name,
    })),
    siteCount: Number(counts.site_count),
    provCount: Number(counts.province_count),
  }
}

async function buildMonthCalendar(campsiteId: string, maxCapacity: number, month: string) {
  const [year, monthNumber] = month.split('-').map(Number)

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(monthNumber) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    throw httpError(400, 'invalid_input', 'Month must use YYYY-MM format.')
  }

  const monthStart = `${month}-01`
  const monthEnd = `${monthNumber === 12 ? year + 1 : year}-${String(
    monthNumber === 12 ? 1 : monthNumber + 1,
  ).padStart(2, '0')}-01`

  const { rows } = await pool.query<{
    day: string
    capacity: number
    booked: number
    is_closed: boolean
    is_past: boolean
  }>(
    `select d::date::text as day,
            coalesce(i.capacity, $2) as capacity,
            coalesce(i.booked, 0) as booked,
            coalesce(i.is_closed, false) as is_closed,
            (d::date < vn_today()) as is_past
       from generate_series($3::date, $4::date - interval '1 day', interval '1 day') d
       left join campsite_day_inventory i
         on i.campsite_id = $1 and i.day = d::date
      order by 1`,
    [campsiteId, maxCapacity, monthStart, monthEnd],
  )

  return rows.map((r) => {
    const left = r.is_closed ? 0 : Math.max(r.capacity - r.booked, 0)
    const kind = r.is_closed || left === 0 ? 'off' : left === r.capacity ? 'free' : 'part'

    return {
      date: r.day,
      day: Number(r.day.slice(-2)),
      cap: Number(r.capacity),
      booked: Number(r.booked),
      left,
      closed: r.is_closed,
      past: r.is_past,
      kind,
    }
  })
}

export async function getCampsiteDetail(id: string, month: string) {
  const { rows } = await pool.query<PublicCampsiteRow & {
    owner_full_name: string
    owner_joined_at: Date
    owner_site_count: number
  }>(
    `select pc.*,
            c.created_at,
            p.full_name as owner_full_name,
            p.created_at as owner_joined_at,
            (select count(*)::int
               from campsites owned
              where owned.owner_id = c.owner_id
                and owned.listing_status = 'listed') as owner_site_count,
            case
              when coalesce(i.is_closed, false) then 0
              else greatest(coalesce(i.capacity, pc.max_capacity) - coalesce(i.booked, 0), 0)
            end as places_left
       from public_campsites pc
       join campsites c on c.id = pc.id
       join profiles p on p.id = c.owner_id
       left join owner_profiles op on op.user_id = c.owner_id
       left join campsite_day_inventory i
         on i.campsite_id = pc.id and i.day = vn_today()
      where pc.id = $1`,
    [id],
  )

  const c = rows[0]
  if (!c) throw httpError(404, 'not_found', 'Campsite not found.')

  const [stayOptions, nearbyPlaces, reviewRows, photoRows, similarRows] = await Promise.all([
    pool.query<{ name: string; description: string | null; price_vnd: number }>(
      'select name, description, price_vnd from stay_options where campsite_id = $1 order by sort_order',
      [id],
    ),
    pool.query<{ name: string; distance_label: string }>(
      'select name, distance_label from nearby_places where campsite_id = $1',
      [id],
    ),
    pool.query<{
      id: string
      booking_id: string
      campsite_id: string
      author_id: string
      rating: number
      cleanliness: number
      infrastructure: number
      date: string
      body: string
      author: string
      owner_reply_text: string | null
    }>(
      `select r.id, r.booking_id, r.campsite_id, r.author_id,
              r.rating, r.cleanliness, r.infrastructure,
              r.created_at::date::text as date,
              r.body, p.full_name as author, r.owner_reply_text
         from reviews r
         join profiles p on p.id = r.author_id
        where r.campsite_id = $1 and r.status = 'visible'
        order by r.created_at desc`,
      [id],
    ),
    pool.query<{ storage_path: string; is_cover: boolean }>(
      'select storage_path, is_cover from campsite_photos where campsite_id = $1 order by sort_order',
      [id],
    ),
    pool.query<PublicCampsiteRow>(
      `${publicCampsiteSelect}
        and pc.id <> $1
        and pc.province = $2
        order by coalesce(pc.avg_rating, 0) desc, pc.review_count desc
        limit 4`,
      [id, c.province],
    ),
  ])

  const ownerName = c.owner_business_name ?? c.owner_full_name
  const site = {
    ...toSummary(c),
    owner: ownerName,
    photos: photoRows.rows.map((p) => ({
      url: storage.publicUrl(PHOTO_BUCKET, p.storage_path),
      isCover: p.is_cover,
    })),
    near: nearbyPlaces.rows.map((n) => `${n.name} — ${n.distance_label}`),
    stay: stayOptions.rows.map(
      (s) => [s.name, s.description ?? '', Number(s.price_vnd)] as [string, string, number],
    ),
  }

  const calendar = await buildMonthCalendar(id, Number(c.max_capacity), month)

  return {
    site,
    owner: {
      name: ownerName,
      joined: monthYear(c.owner_joined_at),
      siteCount: Number(c.owner_site_count),
    },
    reviews: reviewRows.rows.map((r) => ({
      id: r.id,
      bookingId: r.booking_id,
      siteId: r.campsite_id,
      userId: r.author_id,
      rating: r.rating,
      clean: r.cleanliness,
      infra: r.infrastructure,
      date: r.date,
      status: 'visible' as const,
      flagged: false,
      text: r.body,
      author: r.author,
      ownerReply: r.owner_reply_text,
    })),
    similar: similarRows.rows.map(toSummary),
    calendar,
  }
}
