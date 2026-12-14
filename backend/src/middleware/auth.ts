import type { NextFunction, Request, Response } from 'express'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { env } from '../config/env.js'
import { pool } from '../db/pool.js'
import { httpError } from '../utils/errors.js'

type Role = 'camper' | 'owner' | 'admin'
type Status = 'active' | 'suspended'
export type Profile = { id: string; role: Role; status: Status; fullName: string }

// Supabase publishes the project's current signing keys here; jose fetches and caches them.
const jwks: JWTVerifyGetKey | null = env.SUPABASE_JWKS_URL ? createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL)) : null

// Shared with modules/auth: looked up right after login/refresh too, so a suspended
// account is refused even before its old token would have expired.
export async function loadProfile(userId: string): Promise<Profile | null> {
  const { rows } = await pool.query<{ role: Role; status: Status; full_name: string }>(
    'select role, status, full_name from profiles where id = $1',
    [userId],
  )
  const profile = rows[0]
  return profile ? { id: userId, role: profile.role, status: profile.status, fullName: profile.full_name } : null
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
