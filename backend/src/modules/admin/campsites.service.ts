import { pool } from '../../db/pool.js'
import { removeFile } from '../../db/storage.js'
import { withTransaction } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import type { AdminCampsiteEdit, AdminCampsiteListing, AdminCampsiteQuery, AdminCampsiteView } from './campsites.schemas.js'

const baseSelect = `
  select c.id, c.name, c.province as prov, c.address as addr, coalesce(c.district, '') as district,
         c.description as "desc", c.category as cat, c.latitude::float8 as lat, c.longitude::float8 as lng,
         c.base_price_vnd as price, c.max_capacity as cap, c.owner_id as "ownerId", p.full_name as owner,
         c.listing_status as listing, coalesce(v.status::text, 'none') as ver, c.is_active as active,
         coalesce(r.avg_rating, 0)::float8 as rating, coalesce(r.review_count, 0)::int as nrev,
         exists(select 1 from bookings where campsite_id = c.id) as "hasBookings"
    from campsites c
    join profiles p on p.id = c.owner_id
    left join campsite_rating_stats r on r.campsite_id = c.id
    left join lateral (
      select status from verification_requests where campsite_id = c.id order by created_at desc, id desc limit 1
    ) v on true
`

export async function listAdminCampsites(filters: AdminCampsiteQuery) {
  const { rows } = await pool.query<AdminCampsiteView>(`${baseSelect}
    where ($1::text is null or strpos(lower(concat_ws(' ', c.name, p.full_name, c.province)), lower($1)) > 0)
      and ($2::listing_status is null or c.listing_status = $2)
      and ($3::text is null or coalesce(v.status::text, 'none') = $3)
    order by c.created_at desc, c.id desc
  `, [filters.q || null, filters.listing ?? null, filters.verification ?? null])
  return rows
}

export async function getAdminCampsite(id: string) {
  const { rows: [site] } = await pool.query<AdminCampsiteView>(`${baseSelect} where c.id = $1`, [id])
  if (!site) throw httpError(404, 'not_found', 'Campsite not found.')
  return site
}

export async function updateAdminCampsite(id: string, edit: AdminCampsiteEdit) {
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(`
      update campsites set name = coalesce($2, name), province = coalesce($3, province),
        address = coalesce($4, address), district = case when $5::text is null then district else nullif($5, '') end,
        description = coalesce($6, description), category = coalesce($7, category),
        latitude = coalesce($8, latitude), longitude = coalesce($9, longitude),
        base_price_vnd = coalesce($10, base_price_vnd), max_capacity = coalesce($11, max_capacity)
      where id = $1
    `, [id, edit.name, edit.prov, edit.addr, edit.district, edit.desc, edit.cat, edit.lat, edit.lng, edit.price, edit.cap])
    if (!rowCount) throw httpError(404, 'not_found', 'Campsite not found.')
    if (edit.cap !== undefined) {
      await client.query(`
        update campsite_day_inventory set capacity = $2
        where campsite_id = $1 and day >= vn_today() and not is_override and not is_closed
      `, [id, edit.cap])
    }
  })
}

export async function setAdminCampsiteListing(id: string, listing: AdminCampsiteListing) {
  const { rowCount } = await pool.query('update campsites set listing_status = $2 where id = $1', [id, listing])
  if (!rowCount) throw httpError(404, 'not_found', 'Campsite not found.')
}

export async function deleteAdminCampsite(id: string) {
  const files = await withTransaction(async (client) => {
    const { rowCount } = await client.query('select id from campsites where id = $1 for update', [id])
    if (!rowCount) throw httpError(404, 'not_found', 'Campsite not found.')
    const { rows: [usage] } = await client.query<{ booked: boolean }>(
      'select exists(select 1 from bookings where campsite_id = $1) as booked', [id],
    )
    if (usage.booked) {
      throw httpError(409, 'campsite_has_bookings', 'This campsite has booking history and cannot be deleted. Hide the listing instead.')
    }
    const { rows } = await client.query<{ bucket: string; path: string }>(`
      select 'campsite-photos' as bucket, storage_path as path from campsite_photos where campsite_id = $1
      union
      select 'verification-docs', d.storage_path from verification_documents d
      join verification_requests r on r.id = d.request_id where r.campsite_id = $1
      union
      select 'report-evidence', evidence_path from reports where campsite_id = $1 and evidence_path is not null
    `, [id])
    await client.query('delete from campsites where id = $1', [id])
    return rows
  })
  // Supabase Storage is separate from the database transaction.
  await Promise.allSettled(files.map(({ bucket, path }) => removeFile(bucket, path)))
}
