import type { Pool } from 'pg'
import type { SupabaseClient } from '@supabase/supabase-js'

export async function deleteTestUsersByEmail(pool: Pool, admin: SupabaseClient, emails: string[]): Promise<void> {
  if (emails.length === 0) return
  const { rows } = await pool.query('select id from profiles where email = any($1)', [emails])
  if (rows.length === 0) return
  const ids = rows.map((row) => row.id)

  await pool.query(
    'delete from bookings where campsite_id in (select id from campsites where owner_id = any($1)) or camper_id = any($1)',
    [ids],
  )
  await pool.query('delete from campsites where owner_id = any($1)', [ids])

  for (const row of rows) {
    const { error } = await admin.auth.admin.deleteUser(row.id)
    if (error) throw new Error(`deleteTestUsersByEmail: failed to delete ${row.id}: ${error.message}`)
  }

  const { rows: remaining } = await pool.query('select email from profiles where email = any($1)', [emails])
  if (remaining.length > 0) {
    throw new Error(`deleteTestUsersByEmail: still present after delete: ${remaining.map((r) => r.email).join(', ')}`)
  }
}
