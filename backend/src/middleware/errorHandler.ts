import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../utils/errors.js'
import { log, stackLocations } from '../utils/logger.js'

// Database constraints that mean "business rule broken" rather than "bad input".
const constraintMessages: Record<string, string> = {
  inventory_within_capacity: 'Not enough places left for the dates you picked.',
  inventory_closed_day_empty: 'This day already has bookings, so it cannot be closed.',
  bookings_rejection_has_reason: 'Please give a reason for rejecting.',
  reviews_flag_has_reason: 'Please give a reason for flagging this review.',
}

type DbError = Error & { code?: string; type?: string; constraint?: string }

export function notFound(_req: Request, _res: Response, next: NextFunction) {
  next(new HttpError(404, 'not_found', 'Not found.'))
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  res.once('finish', () => {
    const status = res.statusCode
    const diagnostic = (err ?? {}) as DbError
    const errorCode = err instanceof HttpError ? err.code
      : diagnostic.type === 'entity.parse.failed' ? 'invalid_json'
      : diagnostic.type === 'entity.too.large' ? 'payload_too_large'
      : typeof diagnostic.code === 'string' && /^[0-9A-Z]{5}$/.test(diagnostic.code) ? diagnostic.code
      : 'internal_error'
    log(status >= 500 ? 'error' : 'warn', 'request.failed', {
      requestId: req.requestId, method: req.method, path: req.originalUrl.split('?')[0], status,
      errorCode,
      ...(status >= 500 ? { stack: stackLocations(err) } : {}),
    })
  })
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.code, message: err.message })
  }
  const e = (err ?? {}) as DbError
  if (e.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'invalid_json', message: 'The request body is not valid JSON.' })
  }
  if (e.type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large', message: 'The uploaded file is too large.' })
  }
  if (e.code === '23514' && e.constraint && constraintMessages[e.constraint]) {
    return res.status(409).json({ error: 'rule_violation', message: constraintMessages[e.constraint] })
  }
  switch (e.code) {
      case 'P0001':
        return res.status(409).json({
          error: 'not_enough_places',
          message: 'Not enough places left for the dates you picked.',
        })
      case 'P0002':
        return res.status(404).json({
          error: 'campsite_not_found',
          message: 'This campsite is unavailable.',
        })
      case '22023':
        return res.status(400).json({
          error: 'invalid_booking',
          message: 'Please provide valid booking details.',
        })
    case '42501':
      return res.status(403).json({ error: 'forbidden', message: 'You do not have permission to do this.' })
    case '23505':
      return res.status(409).json({ error: 'duplicate', message: 'This already exists.' })
    case '22P02':
    case '22007':
    case '23502':
    case '23503':
    case '23514':
      return res.status(400).json({ error: 'invalid_input', message: 'Some of the data is not valid.' })
  }
  res.status(500).json({ error: 'internal_error', message: 'Something went wrong. Please try again.' })
}
