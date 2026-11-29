import { log, pathname, requestId } from '../utils/logger.ts'

/** Log metadata without consuming responses or changing fetch failure semantics. */
export async function tracedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const id = requestId(headers.get('X-Request-ID'))
  headers.set('X-Request-ID', id)
  const fields = { requestId: id, attemptId: crypto.randomUUID(), method: init.method ?? 'GET', path: pathname(url) }
  const started = performance.now()
  log('info', 'request.started', fields)
  try {
    const response = await fetch(url, { ...init, headers })
    log(response.ok ? 'info' : 'warn', 'request.completed', {
      ...fields, status: response.status, durationMs: Math.round((performance.now() - started) * 100) / 100,
      responseRequestId: requestId(response.headers.get('X-Request-ID') ?? id),
    })
    return response
  } catch (error) {
    log('error', 'request.failed', {
      ...fields, status: 0, errorCode: init.signal?.aborted ? 'request_aborted' : 'network_error',
      durationMs: Math.round((performance.now() - started) * 100) / 100,
    })
    throw error
  }
}
