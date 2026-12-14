import { pool } from '../../db/pool.js'
import { httpError } from '../../utils/errors.js'
import { publicCampsiteSelect, toSummary, type PublicCampsiteRow } from '../campsites/campsites.service.js'

export async function getFavoriteIds(userId: string): Promise<string[]> {
  const { rows } = await pool.query<{ campsite_id: string }>(
    'select campsite_id from favorites where user_id = $1',
    [userId],
  )
  return rows.map((r) => r.campsite_id)
}

export async function listFavorites(userId: string) {
  const { rows } = await pool.query<PublicCampsiteRow>(
    `${publicCampsiteSelect}
      where pc.id in (select campsite_id from favorites where user_id = $1)`,
    [userId],
  )
  return rows.map(toSummary)
}

export async function addFavorite(userId: string, campsiteId: string): Promise<void> {
  const { rows } = await pool.query('select 1 from public_campsites where id = $1', [campsiteId])
  if (!rows[0]) throw httpError(404, 'not_found', 'Campsite not found.')

  await pool.query(
    'insert into favorites (user_id, campsite_id) values ($1, $2) on conflict do nothing',
    [userId, campsiteId],
  )
}

export async function removeFavorite(userId: string, campsiteId: string): Promise<void> {
  await pool.query('delete from favorites where user_id = $1 and campsite_id = $2', [userId, campsiteId])
}
