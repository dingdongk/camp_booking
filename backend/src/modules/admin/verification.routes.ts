import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { reviewVerificationBody, verificationParams } from './verification.schemas.js'
import { listVerificationRequests, reviewVerification } from './verification.service.js'

export const adminVerificationRouter = Router()

adminVerificationRouter.use(auth, requireRole('admin'))
adminVerificationRouter.get('/', async (_req, res) => {
  res.json(await listVerificationRequests())
})
adminVerificationRouter.patch('/:id', validate({ params: verificationParams, body: reviewVerificationBody }),
  async (req, res) => {
    await reviewVerification(req.user!.id, req.params.id as string, req.body)
    res.sendStatus(204)
  },
)
