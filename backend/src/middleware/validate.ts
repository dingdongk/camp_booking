import type { NextFunction, Request, Response } from 'express'
import type { ZodType } from 'zod'
import { httpError } from '../utils/errors.js'

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType }

// Express 5 makes req.query read-only, so only the parsed body replaces the original.
export const validate = (schemas: Schemas) => (req: Request, _res: Response, next: NextFunction) => {
  for (const part of ['params', 'query', 'body'] as const) {
    const schema = schemas[part]
    if (!schema) continue
    const result = schema.safeParse(req[part])
    if (!result.success) {
      const message = result.error.issues.map((i) => `${i.path.join('.') || part}: ${i.message}`).join('; ')
      return next(httpError(400, 'invalid_input', message))
    }
    if (part === 'body') req.body = result.data
  }
  next()
}
