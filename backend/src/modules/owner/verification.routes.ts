import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { submitVerificationBody, verificationCampsiteParams } from './verification.schemas.js'
import { getVerification, submitVerification } from './verification.service.js'

export const ownerVerificationRouter = Router()

ownerVerificationRouter.use(auth, requireRole('owner'))

ownerVerificationRouter.get('/:id/verification', validate({ params: verificationCampsiteParams }), async (req, res) => {
  res.json(await getVerification(req.user!.id, req.params.id as string))
})

ownerVerificationRouter.post(
  '/:id/verification',
  validate({ params: verificationCampsiteParams, body: submitVerificationBody }),
  async (req, res) => {
    await submitVerification(req.user!.id, req.params.id as string, req.body.documents, req.body.note)
    res.status(201).json({ ok: true })
  },
)
