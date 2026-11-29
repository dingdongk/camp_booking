type Level = 'info' | 'warn' | 'error'

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  console[level](JSON.stringify({ timestamp: new Date().toISOString(), level, service: 'frontend', event, ...fields }))
}

export function requestId(value?: string | null): string {
  return value && /^[a-zA-Z0-9_-]{1,64}$/.test(value) ? value : crypto.randomUUID()
}

export function pathname(url: string): string {
  try { return new URL(url, 'http://frontend.invalid').pathname } catch { return '[invalid-url]' }
}

const reported = new WeakSet<object>()

export function reportRuntimeError(event: string, error: unknown) {
  if (error && typeof error === 'object') {
    if (reported.has(error)) return
    reported.add(error)
  }
  // Error messages and rejection values can contain user input, tokens or chat text.
  const stack = error instanceof Error ? error.stack?.split('\n').slice(1, 9).flatMap((line) => {
    const location = line.match(/([\w.-]+\.[cm]?[jt]sx?)(?:\?[^\s:)]*)?:(\d+):(\d+)/)
    return location ? [`${location[1]}:${location[2]}:${location[3]}`] : []
  }) : []
  log('error', event, { errorCode: 'runtime_error', stack: stack ?? [] })
}

export function installErrorLogging(): () => void {
  const onError = (event: ErrorEvent) => reportRuntimeError('browser.error', event.error)
  const onRejection = (event: PromiseRejectionEvent) => reportRuntimeError('browser.unhandled_rejection', event.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
