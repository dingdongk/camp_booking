import { createClient } from '@supabase/supabase-js'
import { env } from '../../config/env.js'
import { loadProfile } from '../../middleware/auth.js'
import { httpError } from '../../utils/errors.js'

export const REFRESH_COOKIE = 'vc_refresh'
export const REFRESH_COOKIE_PATH = '/api/v1/auth'

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: env.COOKIE_SECURE,
    path: REFRESH_COOKIE_PATH,
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days; Supabase itself decides when the refresh token actually stops working
  }
}

// A fresh client per call, never persisting a session on the backend: each login/refresh is one user's session.
function supabaseAuth() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set to use authentication.')
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

type Session = { access_token: string; refresh_token: string; expires_at?: number; user: { id: string } }

/** Loads the profile for a freshly issued session and refuses it if the account is gone or suspended. */
async function sessionResult(client: ReturnType<typeof supabaseAuth>, session: Session) {
  const profile = await loadProfile(session.user.id)
  if (!profile) throw httpError(401, 'invalid_token', 'This account no longer exists.')
  if (profile.status === 'suspended') {
    await client.auth.admin.signOut(session.access_token, 'global').catch(() => {})
    throw httpError(403, 'account_suspended', 'Your account has been suspended. Please contact an administrator.')
  }
  return { accessToken: session.access_token, expiresAt: session.expires_at, user: profile, refreshToken: session.refresh_token }
}

export async function login(email: string, password: string) {
  const client = supabaseAuth()
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw httpError(401, 'invalid_credentials', 'Incorrect email or password.')
  return sessionResult(client, data.session)
}

export async function refresh(refreshToken: string) {
  const client = supabaseAuth()
  const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken })
  if (error || !data.session) throw httpError(401, 'invalid_token', 'Your session has expired. Please log in again.')
  return sessionResult(client, data.session)
}

export async function logout(accessToken: string) {
  const client = supabaseAuth()
  await client.auth.admin.signOut(accessToken, 'global').catch(() => {})
}

export async function register(input: { email: string; password: string; fullName: string; role: 'camper' | 'owner' }) {
  const client = supabaseAuth()
  const { error } = await client.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { role: input.role, full_name: input.fullName },
  })
  if (!error) return
  const duplicate = /already|exists/i.test(error.message)
  throw httpError(
    duplicate ? 409 : 400,
    duplicate ? 'duplicate' : 'invalid_input',
    duplicate ? 'An account with this email already exists.' : error.message,
  )
}

export async function forgotPassword(email: string) {
  const client = supabaseAuth()
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${env.FRONTEND_URL}/reset-password` })
  // Always looks the same to the caller either way, so no one can use this to find out which emails are registered.
  if (error) console.error('forgot-password request failed (not reported to the caller):', error.message)
}

export async function resetPassword(userId: string, newPassword: string) {
  const client = supabaseAuth()
  const { error } = await client.auth.admin.updateUserById(userId, { password: newPassword })
  if (error) throw httpError(400, 'invalid_input', error.message)
}
