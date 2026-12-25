import { useSyncExternalStore } from 'react'
import { tracedFetch } from '../api/transport'

export interface SessionUser {
  id: string
  role: 'camper' | 'owner' | 'admin'
  status: 'active' | 'suspended'
  fullName: string
  avatarUrl?: string | null
}

type State = { accessToken: string; user: SessionUser } | null

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1'

let state: State = null
const listeners = new Set<() => void>()

function setState(next: State) {
  state = next
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot(): State {
  return state
}

export function useSession(): SessionUser | null {
  return useSyncExternalStore(subscribe, getSnapshot)?.user ?? null
}

export function updateSessionName(fullName: string) {
  if (state) setState({ ...state, user: { ...state.user, fullName } })
}

export function updateSessionAvatar(userId: string, avatarUrl: string) {
  if (state?.user.id === userId) setState({ ...state, user: { ...state.user, avatarUrl } })
}

export function getAccessToken(): string | null {
  return state?.accessToken ?? null
}

async function authFetch(path: string, init: RequestInit = {}) {
  const res = await tracedFetch(`${BASE_URL}/auth${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.message ?? body?.error ?? res.statusText)
  return body
}

export async function login(email: string, password: string): Promise<SessionUser> {
  const body = await authFetch('/login', { method: 'POST', body: JSON.stringify({ email, password }) })
  setState({ accessToken: body.accessToken, user: body.user })
  return body.user
}

export async function register(input: { email: string; password: string; fullName: string; role: 'camper' | 'owner' }) {
  await authFetch('/register', { method: 'POST', body: JSON.stringify(input) })
}

export async function logout() {
  const token = getAccessToken()
  setState(null)
  if (token) {
    await tracedFetch(`${BASE_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {})
  }
}

export async function forgotPassword(email: string) {
  await authFetch('/forgot-password', { method: 'POST', body: JSON.stringify({ email }) })
}

export async function resetPassword(recoveryToken: string, newPassword: string) {
  await authFetch('/reset-password', {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
    headers: { Authorization: `Bearer ${recoveryToken}` },
  })
}

let refreshing: Promise<SessionUser | null> | null = null

export async function refresh(): Promise<SessionUser | null> {
  refreshing ??= authFetch('/refresh', { method: 'POST' })
    .then((body) => {
      setState({ accessToken: body.accessToken, user: body.user })
      return body.user as SessionUser
    })
    .catch(() => {
      setState(null)
      return null
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  return state?.user ?? refresh()
}
