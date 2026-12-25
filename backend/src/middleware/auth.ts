import type { NextFunction, Request, Response } from 'express'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { env } from '../config/env.js'
import { pool } from '../db/pool.js'
import { httpError } from '../utils/errors.js'
import { AVATAR_BUCKET, camperAvatarUrl } from '../modules/profile/avatar.js'

type Role = 'camper' | 'owner' | 'admin'
type Status = 'active' | 'suspended'
export type Profile = { id: string; role: Role; status: Status; fullName: string; avatarUrl?: string | null }

const jwks: JWTVerifyGetKey | null = env.SUPABASE_JWKS_URL ? createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL)) : null

export async function loadProfile(userId: string): Promise<Profile | null> {
  const { rows } = await pool.query<{ role: Role; status: Status; full_name: string; avatar_updated_at: Date | null }>(
    `select p.role, p.status, p.full_name, avatar.updated_at as avatar_updated_at
       from profiles p
       left join storage.objects avatar on p.role = 'camper' and avatar.bucket_id = $2
            and avatar.name = p.id::text || '/camper-avatar'
      where p.id = $1`,
    [userId, AVATAR_BUCKET],
  )
  const profile = rows[0]
  if (!profile) return null
  return {
    id: userId,
    role: profile.role,
    status: profile.status,
    fullName: profile.full_name,
    avatarUrl: profile.avatar_updated_at ? camperAvatarUrl(userId, profile.avatar_updated_at) : null,
  }
}

export async function auth(req: Request, _res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return next(httpError(401, 'unauthorized', 'Please log in.'))
  if (!jwks) return next(new Error('Set SUPABASE_JWKS_URL'))

  let userId: string
  try {
    const { payload } = await jwtVerify(token, jwks)
    if (!payload.sub) throw new Error('no sub')
    userId = payload.sub
  } catch {
    return next(httpError(401, 'invalid_token', 'Your session is invalid or has expired. Please log in again.'))
  }

  try {
    const profile = await loadProfile(userId)
    if (!profile) return next(httpError(401, 'invalid_token', 'This account no longer exists.'))
    if (profile.status === 'suspended') {
      return next(httpError(403, 'account_suspended', 'Your account has been suspended. Please contact an administrator.'))
    }
    req.user = profile
    next()
  } catch (err) {
    next(err)
  }
}

export async function optionalProfile(req: Request): Promise<Profile | null> {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!token || !jwks) return null

  try {
    const { payload } = await jwtVerify(token, jwks)
    if (!payload.sub) return null
    const profile = await loadProfile(payload.sub)
    return profile && profile.status === 'active' ? profile : null
  } catch {
    return null
  }
}
