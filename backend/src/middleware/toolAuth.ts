import type { NextFunction, Request, Response } from 'express'
import { env } from '../config/env.js'
import { httpError } from '../utils/errors.js'

export function requireToolToken(req: Request, _res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!env.TOOL_API_TOKEN || !token || token !== env.TOOL_API_TOKEN) {
    return next(httpError(401, 'unauthorized', 'Invalid tool token.'))
  }
  next()
}
