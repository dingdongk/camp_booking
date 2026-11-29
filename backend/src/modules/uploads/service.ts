import * as storage from '../../db/storage.js'
import type { Profile } from '../../middleware/auth.js'
import { httpError } from '../../utils/errors.js'

// Extension used by every module that writes storage object names; used in reverse here to
// recover the Content-Type when serving a file back out (we never trust a client-supplied name).
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

const PRIVATE_BUCKETS = new Set(['verification-docs', 'report-evidence'])

export async function readFile(requester: Profile, bucket: string, path: string): Promise<{ bytes: Buffer; mime: string }> {
  if (!PRIVATE_BUCKETS.has(bucket)) throw httpError(404, 'not_found', 'Not found.')
  const owner = path.split('/')[0]
  if (owner !== requester.id && requester.role !== 'admin') {
    throw httpError(403, 'forbidden', 'You do not have permission to view this file.')
  }
  const bytes = await storage.getFile(bucket, path)
  const ext = path.split('.').pop() ?? ''
  const mime = Object.entries(EXT).find(([, e]) => e === ext)?.[0] ?? 'application/octet-stream'
  return { bytes, mime }
}
