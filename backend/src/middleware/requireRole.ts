import type { NextFunction, Request, Response } from 'express'
import { httpError } from '../utils/errors.js'

type Role = NonNullable<Request['user']>['role']

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) =>
    req.user && roles.includes(req.user.role)
      ? next()
      : next(httpError(403, 'forbidden', 'You do not have permission to do this.'))
