import * as storage from '../../db/storage.js'
import { httpError } from '../../utils/errors.js'
import { sniffMime } from '../uploads/sniff.js'

export const AVATAR_BUCKET = 'campsite-photos'
export const AVATAR_MAX_BYTES = 4 * 1024 * 1024
const AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function avatarPath(userId: string) {
  return `${userId}/camper-avatar`
}

export function camperAvatarUrl(userId: string, version: Date | number) {
  return `${storage.publicUrl(AVATAR_BUCKET, avatarPath(userId))}?v=${Number(version)}`
}

export async function saveCamperAvatar(userId: string, data: string) {
  const bytes = Buffer.from(data, 'base64')
  if (bytes.length > AVATAR_MAX_BYTES) throw httpError(400, 'file_too_large', 'Choose a photo of 4 MB or less.')

  const mime = sniffMime(bytes)
  if (!mime || !AVATAR_TYPES.has(mime)) {
    throw httpError(400, 'invalid_file_type', 'Choose a JPG, PNG or WebP photo.')
  }

  await storage.putFile(AVATAR_BUCKET, avatarPath(userId), bytes, mime, { upsert: true, cacheControl: '0' })
  return { avatarUrl: camperAvatarUrl(userId, Date.now()) }
}
