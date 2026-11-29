import { getAccessToken, logout, refresh } from '../auth/session'
import { tracedFetch } from './transport'
import { requestId } from '../utils/logger'

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const token = getAccessToken()
  const headers = new Headers(init.headers)
  // A file upload sends its body as a Blob (see api/uploads.ts) and must not get this default:
  // the browser sets the real Content-Type from the Blob itself, which the backend needs intact
  // to tell a file upload from a JSON request.
  if (!(init.body instanceof Blob)) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let res: Response
  try {
    res = await tracedFetch(`${BASE_URL}${path}`, { ...init, headers, credentials: 'include' })
  } catch {
    window.dispatchEvent(new CustomEvent('vc:toast', { detail: 'Could not reach the server. Please check your connection.' }))
    throw new ApiError(0, 'network_error', 'Could not reach the server.')
  }

  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T

  const body = await res.json().catch(() => null)
  const err = new ApiError(res.status, body?.error ?? 'error', body?.message ?? res.statusText)

  if (err.code === 'account_suspended') {
    await logout()
    window.location.href = '/login?suspended=1'
  }
  throw err
}

/** Calls the backend with the current access token; refreshes the session once and retries on a stale token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-Request-ID', requestId(headers.get('X-Request-ID')))
  init = { ...init, headers }
  try {
    return await send<T>(path, init)
  } catch (err) {
    if (err instanceof ApiError && err.status === 401 && getAccessToken()) {
      const user = await refresh()
      if (user) return send<T>(path, init)
    }
    if (err instanceof ApiError && err.status === 401) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`
    }
    throw err
  }
}
