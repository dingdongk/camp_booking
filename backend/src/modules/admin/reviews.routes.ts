import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { adminReviewAction, adminReviewParams } from './reviews.schemas.js'
import { listAdminReviews, moderateReview } from './reviews.service.js'

export const adminReviewsRouter = Router()
adminReviewsRouter.use(auth, requireRole('admin'))

adminReviewsRouter.get('/', async (_req, res) => {
  res.json(await listAdminReviews())
})
adminReviewsRouter.patch('/:id', validate({ params: adminReviewParams, body: adminReviewAction }), async (req, res) => {
  await moderateReview(req.user!.id, req.params.id as string, req.body)
  res.sendStatus(204)
})
