type Level = 'info' | 'warn' | 'error'

/** Callers supply metadata only; never pass request bodies, headers or raw errors. */
export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ timestamp: new Date().toISOString(), level, service: 'backend', event, ...fields })
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

export function stackLocations(error: unknown): string[] {
  if (!(error instanceof Error)) return []
  // Extract file locations only: exception messages can contain credentials or SQL data.
  return error.stack?.split('\n').slice(1, 9).flatMap((line) => {
    const match = line.match(/([\w.-]+\.[cm]?[jt]sx?):(\d+):(\d+)/)
    return match ? [match[0]] : []
  }) ?? []
}
