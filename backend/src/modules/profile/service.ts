import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { z } from 'zod'
import { env } from '../../config/env.js'
import * as storage from '../../db/storage.js'
import { pool } from '../../db/pool.js'
import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'
import { sniffMime } from '../uploads/sniff.js'
import type { camperProfileBody, ownerProfileBody } from './schemas.js'

type OwnerProfileBody = z.infer<typeof ownerProfileBody>

const LOGO_BUCKET = 'campsite-photos'
const LOGO_MAX_BYTES = 5 * 1024 * 1024
const LOGO_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

type Row = {
  full_name: string
  phone: string | null
  email: string
  notification_prefs: string[]
  business_name: string
  business_address: string | null
  tax_code: string | null
  about: string | null
  logo_path: string | null
  created_at: Date
}

function toView(r: Row) {
  return {
    biz: r.business_name,
    name: r.full_name,
    email: r.email,
    phone: r.phone ?? '',
    addr: r.business_address ?? '',
    tax: r.tax_code ?? '',
    about: r.about ?? '',
    notifications: r.notification_prefs,
    logoUrl: r.logo_path ? storage.publicUrl(LOGO_BUCKET, r.logo_path) : null,
    memberSince: r.created_at.toISOString(),
  }
}

async function loadRow(ownerId: string): Promise<Row> {
  const { rows } = await pool.query<Row>(
    `select p.full_name, p.phone, p.email, p.notification_prefs, p.created_at,
            op.business_name, op.business_address, op.tax_code, op.about, op.logo_path
       from profiles p join owner_profiles op on op.user_id = p.id
      where p.id = $1`,
    [ownerId],
  )
  const row = rows[0]
  if (!row) throw httpError(404, 'not_found', 'Profile not found.')
  return row
}

export async function getOwnerProfile(ownerId: string) {
  return toView(await loadRow(ownerId))
}

type CamperProfileRow = {
  full_name: string
  email: string
  phone: string | null
  date_of_birth: string | null
  city: string | null
  bio: string | null
  notification_prefs: string[]
  created_at: Date
}

export async function getCamperProfile(userId: string) {
  const { rows } = await pool.query<CamperProfileRow>(
    `select full_name, email, phone, to_char(date_of_birth, 'YYYY-MM-DD') as date_of_birth, city, bio,
            notification_prefs, created_at
       from profiles
      where id = $1`,
    [userId],
  )

  const r = rows[0]
  if (!r) throw httpError(404, 'not_found', 'Profile not found.')

  return {
    name: r.full_name,
    dob: r.date_of_birth ?? '',
    email: r.email,
    phone: r.phone ?? '',
    city: r.city ?? '',
    bio: r.bio ?? '',
    since: r.created_at.toISOString(),
    notifications: r.notification_prefs,
  }
}

export async function saveCamperProfile(userId: string, body: z.infer<typeof camperProfileBody>) {
  await asUser(userId, async (client) => {
    const result = await client.query(
      `update profiles
          set full_name = $2, date_of_birth = $3, phone = $4, city = $5, bio = $6
        where id = $1 and role = 'camper' and status = 'active'`,
      [userId, body.name, body.dob || null, body.phone || null, body.city || null, body.bio || null],
    )
    if (!result.rowCount) throw httpError(404, 'not_found', 'Profile not found.')
  })
  return getCamperProfile(userId)
}

export async function saveCamperPreferences(userId: string, notifications: string[]) {
  return asUser(userId, async (client) => {
    const { rows } = await client.query<{ notifications: string[] }>(
      `update profiles set notification_prefs = $2
        where id = $1 and role = 'camper' and status = 'active'
        returning notification_prefs as notifications`,
      [userId, notifications],
    )
    if (!rows[0]) throw httpError(404, 'not_found', 'Profile not found.')
    return rows[0]
  })
}

export async function saveOwnerProfile(ownerId: string, body: OwnerProfileBody) {
  let logoPath: string | undefined
  let oldLogoPath: string | null = null
  if (body.logo) {
    const bytes = Buffer.from(body.logo.data, 'base64')
    if (bytes.length > LOGO_MAX_BYTES) throw httpError(400, 'file_too_large', 'Logo must be 5 MB or smaller.')
    const mime = sniffMime(bytes)
    if (!mime || !LOGO_EXT[mime]) throw httpError(400, 'invalid_file_type', 'Logo must be a JPEG, PNG or WebP image.')
    oldLogoPath = (await loadRow(ownerId)).logo_path
    logoPath = `${ownerId}/logo-${randomUUID()}.${LOGO_EXT[mime]}`
    await storage.putFile(LOGO_BUCKET, logoPath, bytes, mime)
  }

  await asUser(ownerId, async (client) => {
    await client.query('update profiles set full_name = $2, phone = $3, notification_prefs = $4 where id = $1', [
      ownerId,
      body.fullName,
      body.phone ?? null,
      body.notifications,
    ])
    const fields = ['business_name = $2', 'business_address = $3', 'tax_code = $4', 'about = $5']
    const params: unknown[] = [ownerId, body.businessName, body.businessAddress ?? null, body.taxCode ?? null, body.about ?? null]
    if (logoPath) {
      fields.push(`logo_path = $${params.length + 1}`)
      params.push(logoPath)
    }
    await client.query(`update owner_profiles set ${fields.join(', ')} where user_id = $1`, params)
  })

  if (oldLogoPath && oldLogoPath !== logoPath) {
    await storage.removeFile(LOGO_BUCKET, oldLogoPath).catch(() => {})
  }

  return getOwnerProfile(ownerId)
}

export async function changePassword(ownerId: string, currentPassword: string, newPassword: string): Promise<void> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set.')
  const { rows } = await pool.query<{ email: string }>('select email from profiles where id = $1', [ownerId])
  const email = rows[0]?.email
  if (!email) throw httpError(404, 'not_found', 'Profile not found.')

  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: signInError } = await client.auth.signInWithPassword({ email, password: currentPassword })
  if (signInError) throw httpError(400, 'invalid_current_password', 'Your current password is incorrect.')

  const { error } = await client.auth.admin.updateUserById(ownerId, { password: newPassword })
  if (error) throw httpError(400, 'invalid_input', error.message)
}
