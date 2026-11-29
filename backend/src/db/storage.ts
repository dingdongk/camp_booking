import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'
import { httpError } from '../utils/errors.js'

// A single client for every Storage call: unlike auth (one client per login), there is no
// per-user session to isolate here — every call already carries its own bucket + path.
const supabase =
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })
    : null

function client() {
  if (!supabase) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set to use Storage.')
  return supabase
}

export async function putFile(bucket: string, path: string, bytes: Buffer, contentType: string) {
  const { error } = await client().storage.from(bucket).upload(path, bytes, { contentType, upsert: false })
  if (error) throw error
}

export async function getFile(bucket: string, path: string): Promise<Buffer> {
  const { data, error } = await client().storage.from(bucket).download(path)
  if (error || !data) throw httpError(404, 'not_found', 'File not found.')
  return Buffer.from(await data.arrayBuffer())
}

export function publicUrl(bucket: string, path: string): string {
  return client().storage.from(bucket).getPublicUrl(path).data.publicUrl
}

export async function removeFile(bucket: string, path: string) {
  await client().storage.from(bucket).remove([path])
}
