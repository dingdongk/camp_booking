import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'
import { log } from '../utils/logger.js'

export const requestLogger: RequestHandler = (req, res, next) => {
  const incoming = req.get('X-Request-ID')
  const requestId = incoming && /^[a-zA-Z0-9_-]{1,64}$/.test(incoming) ? incoming : randomUUID()
  req.requestId = requestId
  res.setHeader('X-Request-ID', requestId)
  const fields = { requestId, method: req.method, path: req.path }
  const started = performance.now()
  log('info', 'request.started', fields)
  let recorded = false
  const completed = (aborted: boolean) => {
    if (recorded) return
    recorded = true
    const status = aborted ? 499 : res.statusCode
    log(aborted || status >= 400 ? (status >= 500 ? 'error' : 'warn') : 'info',
      aborted ? 'request.aborted' : 'request.completed',
      { ...fields, status, durationMs: Math.round((performance.now() - started) * 100) / 100 })
  }
  res.once('finish', () => completed(false))
  res.once('close', () => completed(!res.writableFinished))
  next()
}
