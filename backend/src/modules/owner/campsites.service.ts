import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import * as storage from '../../db/storage.js'
import { pool, type Queryable } from '../../db/pool.js'
import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { HOLDS_CAPACITY } from '../bookings/rules.js'
import { sniffMime } from '../uploads/sniff.js'
import { CATEGORIES, type campsiteBody } from './campsites.schemas.js'

type CampsiteBody = z.infer<typeof campsiteBody>
type PhotoInput = CampsiteBody['photos'][number]

const CAMPSITE_PHOTO_BUCKET = 'campsite-photos'
const CAMPSITE_PHOTO_MAX_BYTES = 5 * 1024 * 1024
const CAMPSITE_PHOTO_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

type ResolvedPhoto = { path: string; isCover: boolean; sortOrder: number }
type SkippedPhoto = { index: number; reason: string }

// Uploads happen here, not over HTTP: by the time this runs, the campsite's other fields have
// already passed assertCreatable()/the caller's own checks, so nothing is uploaded for a request
// that was going to be rejected anyway. A draft never uploads at all, regardless of what the
// client sent — the backend decides this from `listingStatus`, not from trusting an empty list.
async function processPhotos(
  ownerId: string,
  listingStatus: CampsiteBody['listingStatus'],
  photos: PhotoInput[],
): Promise<{ photos: ResolvedPhoto[]; skipped: SkippedPhoto[]; uploadedPaths: string[] }> {
  const uploadedPaths: string[] = []
  const skipped: SkippedPhoto[] = []
  const resolved: ResolvedPhoto[] = []

  for (const [index, photo] of photos.entries()) {
    if (photo.kind === 'existing') {
      resolved.push({ path: photo.path, isCover: photo.isCover, sortOrder: photo.sortOrder })
      continue
    }
    if (listingStatus === 'draft') continue // drafts never touch Storage, no matter what the client sent

    const bytes = Buffer.from(photo.data, 'base64')
    if (bytes.length > CAMPSITE_PHOTO_MAX_BYTES) {
      skipped.push({ index, reason: `Larger than the ${CAMPSITE_PHOTO_MAX_BYTES / (1024 * 1024)} MB limit.` })
      continue
    }
    const mime = sniffMime(bytes)
    if (!mime || !CAMPSITE_PHOTO_EXT[mime]) {
      skipped.push({ index, reason: 'Not a supported image type (JPEG, PNG or WebP).' })
      continue
    }
    const path = `${ownerId}/${randomUUID()}.${CAMPSITE_PHOTO_EXT[mime]}`
    await storage.putFile(CAMPSITE_PHOTO_BUCKET, path, bytes, mime)
    uploadedPaths.push(path)
    resolved.push({ path, isCover: photo.isCover, sortOrder: photo.sortOrder })
  }

  return { photos: resolved, skipped, uploadedPaths }
}

async function cleanupUploaded(paths: string[]): Promise<void> {
  await Promise.all(paths.map((p) => storage.removeFile(CAMPSITE_PHOTO_BUCKET, p).catch(() => {})))
}

// The `province` column is free text (see migration comment); there is no provinces table yet,
// so the options the owner form offers are hardcoded here, matching the project's reference list.
const PROVINCES = [
  'Tuyen Quang (Tuyen Quang, Ha Giang)',
  'Lao Cai (Lao Cai, Yen Bai)',
  'Thai Nguyen (Thai Nguyen, Bac Kan)',
  'Phu Tho (Phu Tho, Vinh Phuc, Hoa Binh)',
  'Bac Ninh (Bac Ninh, Bac Giang)',
  'Hung Yen (Hung Yen, Thai Binh)',
  'Hai Phong City (Hai Phong City, Hai Duong)',
  'Ninh Binh (Ninh Binh, Nam Dinh, Ha Nam)',
  'Quang Tri (Quang Binh, Quang Tri)',
  'Da Nang City (Da Nang City, Quang Nam)',
  'Quang Ngai (Quang Ngai, Kon Tum)',
  'Gia Lai (Gia Lai, Binh Dinh)',
  'Khanh Hoa (Khanh Hoa, Ninh Thuan)',
  'Lam Dong (Lam Dong, Binh Thuan, Dak Nong)',
  'Ho Chi Minh City (Ho Chi Minh City, Binh Duong, Ba Ria Vung Tau)',
  'Dong Nai (Dong Nai, Binh Phuoc)',
  'Can Tho City (Can Tho City, Soc Trang, Hau Giang)',
  'Vinh Long (Vinh Long, Ben Tre, Tra Vinh)',
  'Dong Thap (Dong Thap, Tien Giang)',
  'Ca Mau (Ca Mau, Bac Lieu)',
  'An Giang (An Giang, Kien Giang)',
  'Dak Lak (Dak Lak, Phu Yen)',
  'Tay Ninh (Tay Ninh, Long An)',
  'Ha Noi',
  'Cao Bang',
  'Lang Son',
  'Lai Chau',
  'Dien Bien',
  'Son La',
  'Quang Ninh',
  'Thanh Hoa',
  'Nghe An',
  'Ha Tinh',
  'Hue',
]

const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  forest_mountain: 'Forest & mountain',
  beachfront: 'Beachfront',
  lakeside: 'Lakeside',
  glamping: 'Glamping',
  family_friendly: 'Family friendly',
}

export async function getOptions() {
  const { rows } = await pool.query<{ id: number; name: string; kind: 'facility' | 'accessibility' }>(
    'select id, name, kind from amenities order by id',
  )
  return {
    provinces: PROVINCES,
    categories: CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
    amenities: {
      facility: rows.filter((r) => r.kind === 'facility').map(({ id, name }) => ({ id, name })),
      accessibility: rows.filter((r) => r.kind === 'accessibility').map(({ id, name }) => ({ id, name })),
    },
  }
}

type CampsiteRow = {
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
  listing_status: 'draft' | 'listed' | 'hidden'
}

export async function getCampsite(ownerId: string, id: string) {
  const { rows } = await pool.query<CampsiteRow>('select * from campsites where id = $1 and owner_id = $2', [id, ownerId])
  const c = rows[0]
  if (!c) throw httpError(404, 'not_found', 'Campsite not found.')

  const [amenities, photos, stayOptions, nearbyPlaces] = await Promise.all([
    pool.query<{ amenity_id: number }>('select amenity_id from campsite_amenities where campsite_id = $1', [id]),
    pool.query<{ storage_path: string; is_cover: boolean; sort_order: number }>(
      'select storage_path, is_cover, sort_order from campsite_photos where campsite_id = $1 order by sort_order',
      [id],
    ),
    pool.query<{ name: string; description: string | null; price_vnd: number; sort_order: number }>(
      'select name, description, price_vnd, sort_order from stay_options where campsite_id = $1 order by sort_order',
      [id],
    ),
    pool.query<{ name: string; distance_label: string }>('select name, distance_label from nearby_places where campsite_id = $1', [id]),
  ])

  return {
    id: c.id,
    name: c.name,
    province: c.province,
    district: c.district,
    address: c.address,
    latitude: Number(c.latitude),
    longitude: Number(c.longitude),
    category: c.category,
    description: c.description,
    areaHa: c.area_ha === null ? null : Number(c.area_ha),
    basePriceVnd: c.base_price_vnd,
    maxCapacity: c.max_capacity,
    services: c.services,
    listingStatus: c.listing_status,
    amenityIds: amenities.rows.map((r) => r.amenity_id),
    photos: photos.rows.map((p) => ({
      path: p.storage_path,
      url: storage.publicUrl(CAMPSITE_PHOTO_BUCKET, p.storage_path),
      isCover: p.is_cover,
      sortOrder: p.sort_order,
    })),
    stayOptions: stayOptions.rows.map((s) => ({ name: s.name, description: s.description ?? undefined, priceVnd: s.price_vnd, sortOrder: s.sort_order })),
    nearbyPlaces: nearbyPlaces.rows.map((n) => ({ name: n.name, distanceLabel: n.distance_label })),
  }
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthYear = (d: Date) => `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`

type CampsiteViewRow = {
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
  listing_status: 'draft' | 'listed' | 'hidden'
  is_active: boolean
  owner_id: string
  created_at: Date
  verification_status: string
  is_verified: boolean
  review_count: number
  avg_rating: number
  avg_cleanliness: number
  avg_infrastructure: number
  facilities: string[]
  accessibility: string[]
  owner_business_name: string | null
  owner_full_name: string
  owner_joined_at: Date
  owner_site_count: number
}

// Shared by getCampsiteView() and getCalendar(): a month of CalendarDay rows for one campsite.
// A day with no campsite_day_inventory row yet just follows the campsite's default max_capacity.
async function buildMonthCalendar(campsiteId: string, maxCapacity: number, month: string) {
  const [y, m] = month.split('-').map(Number)
  const monthStart = `${month}-01`
  const monthEnd = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`
  const { rows } = await pool.query<{ day: string; capacity: number; booked: number; is_closed: boolean; is_past: boolean }>(
    `select d::date::text as day,
            coalesce(i.capacity, $2) as capacity,
            coalesce(i.booked, 0) as booked,
            coalesce(i.is_closed, false) as is_closed,
            (d::date < vn_today()) as is_past
       from generate_series($3::date, $4::date - interval '1 day', interval '1 day') d
       left join campsite_day_inventory i on i.campsite_id = $1 and i.day = d::date
      order by 1`,
    [campsiteId, maxCapacity, monthStart, monthEnd],
  )
  return rows.map((r) => {
    const remaining = r.is_closed ? 0 : Math.max(r.capacity - r.booked, 0)
    const kind = r.is_closed || r.is_past ? 'off' as const : remaining <= 0 ? 'full' as const : remaining < r.capacity ? 'part' as const : 'free' as const
    return { date: r.day, day: Number(r.day.slice(8)), cap: r.capacity, booked: r.booked, left: remaining, closed: r.is_closed, past: r.is_past, kind }
  })
}

// Owner's calendar page (WP08): per-day capacity/bookings for one of their own campsites.
export async function getCalendar(ownerId: string, id: string, month: string) {
  const { rows } = await pool.query<{ name: string; max_capacity: number }>(
    'select name, max_capacity from campsites where id = $1 and owner_id = $2',
    [id, ownerId],
  )
  const c = rows[0]
  if (!c) throw httpError(404, 'not_found', 'Campsite not found.')

  const [y, m] = month.split('-').map(Number)
  const monthStart = `${month}-01`
  const monthEnd = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`

  const [days, bookingRows] = await Promise.all([
    buildMonthCalendar(id, c.max_capacity, month),
    pool.query<{ id: string; ref: string; check_in: string; check_out: string; guests: number; status: string; contact_name: string }>(
      `select id, ref, check_in::text as check_in, check_out::text as check_out, guests, status, contact_name
         from bookings
        where campsite_id = $1 and status = any($2) and check_in < $4 and check_out > $3
        order by check_in`,
      [id, [...HOLDS_CAPACITY], monthStart, monthEnd],
    ),
  ])

  return {
    site: { id, name: c.name, cap: c.max_capacity },
    days,
    closedCount: days.filter((d) => d.closed).length,
    bookings: bookingRows.rows.map((b) => ({
      id: b.id,
      ref: b.ref,
      from: b.check_in,
      to: b.check_out,
      guests: b.guests,
      status: b.status,
      camper: { name: b.contact_name },
    })),
  }
}

// Owner closes a day or overrides its capacity. capacityOverride = null restores the campsite's
// default max_capacity for that day. `booked` is never touched here, so existing bookings are
// unaffected; the DB's inventory_within_capacity/inventory_closed_day_empty constraints reject an
// unsafe change (caught by the global errorHandler and turned into a 409).
export async function setDaySettings(ownerId: string, id: string, date: string, capacityOverride: number | null, isClosed: boolean) {
  const { rows } = await pool.query<{ max_capacity: number }>(
    'select max_capacity from campsites where id = $1 and owner_id = $2',
    [id, ownerId],
  )
  const c = rows[0]
  if (!c) throw httpError(404, 'not_found', 'Campsite not found.')
  const capacity = capacityOverride ?? c.max_capacity
  await asUser(ownerId, (client) =>
    client.query(
      `insert into campsite_day_inventory (campsite_id, day, capacity, is_override, is_closed)
       values ($1, $2, $3, $4, $5)
       on conflict (campsite_id, day) do update set capacity = $3, is_override = $4, is_closed = $5`,
      [id, date, capacity, capacityOverride !== null, isClosed],
    ),
  )
}

// The owner's own "View" page (strictly owner-only - see campsite-owner-view.md). Mirrors the
// public_campsites view's column expressions (facilities/accessibility arrays, verification,
// rating stats) but is filtered by owner_id instead of listing_status = 'listed', so a draft or
// hidden campsite is still visible to the owner who made it.
export async function getCampsiteView(ownerId: string, id: string, month: string) {
  const { rows } = await pool.query<CampsiteViewRow>(
    `select c.id, c.name, c.province, c.district, c.address, c.latitude, c.longitude,
            c.category, c.description, c.area_ha, c.base_price_vnd, c.max_capacity, c.services,
            c.listing_status, c.is_active, c.owner_id, c.created_at,
            coalesce(v.status::text, 'none') as verification_status,
            coalesce(v.status = 'approved' and c.active_confirmed_at > now() - interval '3 months', false) as is_verified,
            coalesce(r.review_count, 0)::int as review_count,
            coalesce(r.avg_rating, 0)::float as avg_rating,
            coalesce(r.avg_cleanliness, 0)::float as avg_cleanliness,
            coalesce(r.avg_infrastructure, 0)::float as avg_infrastructure,
            array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
                   where ca.campsite_id = c.id and a.kind = 'facility' order by a.name) as facilities,
            array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
                   where ca.campsite_id = c.id and a.kind = 'accessibility' order by a.name) as accessibility,
            op.business_name as owner_business_name,
            p.full_name as owner_full_name,
            p.created_at as owner_joined_at,
            (select count(*)::int from campsites where owner_id = c.owner_id) as owner_site_count
       from campsites c
       join profiles p on p.id = c.owner_id
       left join owner_profiles op on op.user_id = c.owner_id
       left join lateral (select vr.status from verification_requests vr
                            where vr.campsite_id = c.id order by vr.created_at desc limit 1) v on true
       left join campsite_rating_stats r on r.campsite_id = c.id
      where c.id = $1 and c.owner_id = $2`,
    [id, ownerId],
  )
  const c = rows[0]
  if (!c) throw httpError(404, 'not_found', 'Campsite not found.')

  const [stayOptions, nearbyPlaces, reviewRows, todayRows, photoRows] = await Promise.all([
    pool.query<{ name: string; description: string | null; price_vnd: number }>(
      'select name, description, price_vnd from stay_options where campsite_id = $1 order by sort_order',
      [id],
    ),
    pool.query<{ name: string; distance_label: string }>('select name, distance_label from nearby_places where campsite_id = $1', [id]),
    pool.query<{
      id: string; booking_id: string; campsite_id: string; author_id: string; rating: number
      cleanliness: number; infrastructure: number; date: string; status: string; is_flagged: boolean
      body: string; author: string; owner_reply_text: string | null; flag_count: number
    }>(
      `select r.id, r.booking_id, r.campsite_id, r.author_id, r.rating, r.cleanliness, r.infrastructure,
              r.created_at::date::text as date, r.status, r.is_flagged, r.body, p.full_name as author,
              r.owner_reply_text, r.flag_count
         from reviews r
         join profiles p on p.id = r.author_id
        where r.campsite_id = $1 and r.status = 'visible'
        order by r.created_at desc`,
      [id],
    ),
    pool.query<{ left: number }>(
      `select case when coalesce(i.is_closed, false) then 0
                   else greatest(coalesce(i.capacity, c.max_capacity) - coalesce(i.booked, 0), 0) end as left
         from campsites c
         left join campsite_day_inventory i on i.campsite_id = c.id and i.day = vn_today()
        where c.id = $1`,
      [id],
    ),
    pool.query<{ storage_path: string; is_cover: boolean }>(
      'select storage_path, is_cover from campsite_photos where campsite_id = $1 order by sort_order',
      [id],
    ),
  ])

  const calendar = await buildMonthCalendar(id, c.max_capacity, month)

  const ownerName = c.owner_business_name ?? c.owner_full_name
  const site = {
    id: c.id,
    name: c.name,
    prov: c.province,
    addr: c.address,
    ownerId: c.owner_id,
    owner: ownerName,
    price: c.base_price_vnd,
    cap: c.max_capacity,
    rating: c.avg_rating,
    nrev: c.review_count,
    clean: c.avg_cleanliness,
    infra: c.avg_infrastructure,
    ver: c.verification_status,
    listing: c.listing_status,
    active: c.is_active,
    cat: c.category,
    area: c.area_ha === null ? 'Not specified' : `${Number(c.area_ha)} ha`,
    hue: '#2F5D3A', // fallback color when the campsite has no photos
    photos: photoRows.rows.map((p) => ({ url: storage.publicUrl(CAMPSITE_PHOTO_BUCKET, p.storage_path), isCover: p.is_cover })),
    since: monthYear(c.created_at),
    desc: c.description,
    fac: c.facilities,
    srv: c.services,
    acc: c.accessibility,
    lat: Number(c.latitude),
    lng: Number(c.longitude),
    district: c.district ?? '',
    zoom: 12,
    near: nearbyPlaces.rows.map((n) => `${n.name} — ${n.distance_label}`),
    stay: stayOptions.rows.map((s) => [s.name, s.description ?? '', s.price_vnd] as [string, string, number]),
    placesLeft: todayRows.rows[0].left,
  }

  return {
    site,
    owner: { name: ownerName, joined: monthYear(c.owner_joined_at), siteCount: c.owner_site_count },
    reviews: reviewRows.rows.map((r) => ({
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
      ownerReply: r.owner_reply_text,
      flagCount: r.flag_count,
    })),
    similar: [] as never[],
    calendar,
  }
}

export async function replyToReview(ownerId: string, campsiteId: string, reviewId: string, text: string) {
  const result = await pool.query(
    `update reviews set owner_reply_text = $1
      where id = $2 and campsite_id = $3
        and campsite_id in (select id from campsites where owner_id = $4)`,
    [text, reviewId, campsiteId, ownerId],
  )
  if (result.rowCount === 0) throw httpError(404, 'not_found', 'Review not found.')
}

export async function flagReview(ownerId: string, campsiteId: string, reviewId: string, reason: string) {
  const result = await pool.query(
    `update reviews set is_flagged = true, flag_reason = $1, flag_count = flag_count + 1
      where id = $2 and campsite_id = $3 and is_flagged = false and flag_count < 2
        and campsite_id in (select id from campsites where owner_id = $4)`,
    [reason, reviewId, campsiteId, ownerId],
  )
  if (result.rowCount === 0) {
    const { rows } = await pool.query<{ is_flagged: boolean; flag_count: number }>(
      `select is_flagged, flag_count from reviews where id = $1 and campsite_id = $2`,
      [reviewId, campsiteId],
    )
    const r = rows[0]
    if (!r) throw httpError(404, 'not_found', 'Review not found.')
    if (r.is_flagged) throw httpError(409, 'report_pending', 'This review already has a report pending.')
    throw httpError(409, 'report_limit_reached', 'You have reached the report limit for this review.')
  }
}

// Only an admin can put a campsite in 'hidden' (BR-CS-04); an owner sending it gets a 403, not a
// generic 400, so the form can tell the two failure modes apart.
function assertCreatable(body: CampsiteBody) {
  if (body.listingStatus === 'hidden') {
    throw httpError(403, 'forbidden', 'Only an admin can hide a campsite.')
  }
  if (body.photos.filter((p) => p.isCover).length > 1) {
    throw httpError(400, 'invalid_input', 'Only one photo can be the cover photo.')
  }
}

async function writeChildren(client: Queryable, campsiteId: string, body: CampsiteBody, photos: ResolvedPhoto[]) {
  for (const amenityId of body.amenityIds) {
    await client.query('insert into campsite_amenities (campsite_id, amenity_id) values ($1, $2)', [campsiteId, amenityId])
  }
  for (const photo of photos) {
    await client.query('insert into campsite_photos (campsite_id, storage_path, sort_order, is_cover) values ($1, $2, $3, $4)', [
      campsiteId,
      photo.path,
      photo.sortOrder,
      photo.isCover,
    ])
  }
  for (const stay of body.stayOptions) {
    await client.query('insert into stay_options (campsite_id, name, description, price_vnd, sort_order) values ($1, $2, $3, $4, $5)', [
      campsiteId,
      stay.name,
      stay.description ?? null,
      stay.priceVnd,
      stay.sortOrder,
    ])
  }
  for (const place of body.nearbyPlaces) {
    await client.query('insert into nearby_places (campsite_id, name, distance_label) values ($1, $2, $3)', [
      campsiteId,
      place.name,
      place.distanceLabel,
    ])
  }
}

export async function createCampsite(
  ownerId: string,
  body: CampsiteBody,
): Promise<{ id: string; skippedPhotos: SkippedPhoto[] }> {
  assertCreatable(body)
  const { rows: countRows } = await pool.query<{ count: number }>('select count(*)::int as count from campsites where owner_id = $1', [ownerId])
  if (countRows[0].count >= 1) throw httpError(409, 'campsite_limit_reached', 'You can only have one campsite. Edit your existing one instead.')
  const { photos, skipped, uploadedPaths } = await processPhotos(ownerId, body.listingStatus, body.photos)
  try {
    const id = await asUser(ownerId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into campsites
           (owner_id, name, province, district, address, latitude, longitude, category, description,
            area_ha, base_price_vnd, max_capacity, services, listing_status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         returning id`,
        [
          ownerId,
          body.name,
          body.province,
          body.district ?? null,
          body.address,
          body.latitude,
          body.longitude,
          body.category,
          body.description,
          body.areaHa ?? null,
          body.basePriceVnd,
          body.maxCapacity,
          body.services,
          body.listingStatus,
        ],
      )
      const newId = rows[0].id
      await writeChildren(client, newId, body, photos)
      return newId
    })
    return { id, skippedPhotos: skipped }
  } catch (err) {
    await cleanupUploaded(uploadedPaths)
    throw err
  }
}

// Child rows are replaced wholesale (delete then re-insert) rather than diffed, since the form
// always submits the full set — simpler than reconciling individual row changes.
export async function updateCampsite(ownerId: string, id: string, body: CampsiteBody): Promise<{ skippedPhotos: SkippedPhoto[] }> {
  assertCreatable(body)
  const { photos, skipped, uploadedPaths } = await processPhotos(ownerId, body.listingStatus, body.photos)
  try {
    const droppedPaths = await asUser(ownerId, async (client) => {
      const { rowCount } = await client.query(
        `update campsites set
           name = $3, province = $4, district = $5, address = $6, latitude = $7, longitude = $8, category = $9,
           description = $10, area_ha = $11, base_price_vnd = $12, max_capacity = $13, services = $14, listing_status = $15
         where id = $1 and owner_id = $2`,
        [
          id,
          ownerId,
          body.name,
          body.province,
          body.district ?? null,
          body.address,
          body.latitude,
          body.longitude,
          body.category,
          body.description,
          body.areaHa ?? null,
          body.basePriceVnd,
          body.maxCapacity,
          body.services,
          body.listingStatus,
        ],
      )
      if (rowCount === 0) throw httpError(404, 'not_found', 'Campsite not found.')

      const { rows: oldPhotos } = await client.query<{ storage_path: string }>(
        'select storage_path from campsite_photos where campsite_id = $1',
        [id],
      )
      const keptPaths = new Set(photos.map((p) => p.path))
      const dropped = oldPhotos.map((p) => p.storage_path).filter((p) => !keptPaths.has(p))

      await client.query('delete from campsite_amenities where campsite_id = $1', [id])
      await client.query('delete from campsite_photos where campsite_id = $1', [id])
      await client.query('delete from stay_options where campsite_id = $1', [id])
      await client.query('delete from nearby_places where campsite_id = $1', [id])
      await writeChildren(client, id, body, photos)
      return dropped
    })
    // Storage isn't transactional with Postgres; only remove dropped photos once the DB commit
    // that stopped referencing them has actually succeeded.
    await cleanupUploaded(droppedPaths)
    return { skippedPhotos: skipped }
  } catch (err) {
    await cleanupUploaded(uploadedPaths)
    throw err
  }
}

type OwnerCampsiteRow = {
  id: string
  name: string
  province: string
  address: string
  category: string
  base_price_vnd: number
  max_capacity: number
  listing_status: 'draft' | 'listed' | 'hidden'
  is_active: boolean
  active_confirmed_at: Date | null
  verification_status: string
  is_verified: boolean
  confirm_due_at: Date | null
  cover_photo_path: string | null
  booked_tonight: number
}

// public_campsites only lists 'listed' rows; the owner needs drafts/hidden too, so this mirrors
// that view's is_verified/verification_status formulas instead of reusing it (migration L480-508).
export async function listCampsites(ownerId: string) {
  const { rows } = await pool.query<OwnerCampsiteRow>(
    `select c.id, c.name, c.province, c.address, c.category, c.base_price_vnd, c.max_capacity,
            c.listing_status, c.is_active, c.active_confirmed_at,
            coalesce(v.status::text, 'none') as verification_status,
            coalesce(v.status = 'approved' and c.active_confirmed_at > now() - interval '3 months', false) as is_verified,
            (c.active_confirmed_at + interval '3 months') as confirm_due_at,
            (select p.storage_path from campsite_photos p
              where p.campsite_id = c.id order by p.is_cover desc, p.sort_order limit 1) as cover_photo_path,
            coalesce(i.booked, 0)::int as booked_tonight
       from campsites c
       left join lateral (
         select vr.status from verification_requests vr
          where vr.campsite_id = c.id order by vr.created_at desc limit 1
       ) v on true
       left join campsite_day_inventory i on i.campsite_id = c.id and i.day = vn_today()
      where c.owner_id = $1
      order by c.created_at desc`,
    [ownerId],
  )

  const { rows: countRows } = await pool.query<{ confirmed_count: number }>(
    `select count(*)::int as confirmed_count
       from bookings b
       join campsites c on c.id = b.campsite_id
      where c.owner_id = $1 and b.status in ('confirmed', 'arrived', 'checked_in')`,
    [ownerId],
  )

  const lastConfirmed = rows.reduce<Date | null>(
    (max, r) => (r.active_confirmed_at && (!max || r.active_confirmed_at > max) ? r.active_confirmed_at : max),
    null,
  )

  return {
    sites: rows.map((r) => ({
      id: r.id,
      name: r.name,
      province: r.province,
      address: r.address,
      category: r.category,
      categoryLabel: CATEGORY_LABELS[r.category as (typeof CATEGORIES)[number]],
      basePriceVnd: r.base_price_vnd,
      maxCapacity: r.max_capacity,
      listingStatus: r.listing_status,
      isActive: r.is_active,
      verificationStatus: r.verification_status,
      isVerified: r.is_verified,
      activeConfirmedAt: r.active_confirmed_at,
      confirmDueAt: r.confirm_due_at,
      coverPhotoUrl: r.cover_photo_path ? storage.publicUrl(CAMPSITE_PHOTO_BUCKET, r.cover_photo_path) : null,
      bookedTonight: r.booked_tonight,
    })),
    confirmedCount: countRows[0].confirmed_count,
    lastConfirmed,
  }
}

export async function setActive(ownerId: string, id: string, isActive: boolean): Promise<void> {
  const { rowCount } = await asUser(ownerId, (client) =>
    client.query('update campsites set is_active = $3 where id = $1 and owner_id = $2', [id, ownerId, isActive]),
  )
  if (rowCount === 0) throw httpError(404, 'not_found', 'Campsite not found.')
}

export async function confirmAllActive(ownerId: string): Promise<{ confirmed: number }> {
  const { rowCount } = await asUser(ownerId, (client) =>
    client.query("update campsites set active_confirmed_at = now() where owner_id = $1 and listing_status = 'listed'", [ownerId]),
  )
  return { confirmed: rowCount ?? 0 }
}

// Owners never hard-delete a campsite (decision C1): "Delete" just takes it off the listing. A
// real delete is an admin-only action for another work package.
export async function deleteCampsite(ownerId: string, id: string): Promise<void> {
  const { rows } = await pool.query<{ id: string }>('select id from campsites where id = $1 and owner_id = $2', [id, ownerId])
  if (!rows[0]) throw httpError(404, 'not_found', 'Campsite not found.')

  const { rows: active } = await pool.query('select 1 from bookings where campsite_id = $1 and status = any($2) limit 1', [
    id,
    [...HOLDS_CAPACITY],
  ])
  if (active[0]) {
    throw httpError(409, 'has_active_bookings', 'This campsite still has active bookings. Cancel or complete them first.')
  }

  await asUser(ownerId, (client) => client.query("update campsites set listing_status = 'draft' where id = $1 and owner_id = $2", [id, ownerId]))
}
