import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { createReviewBody, reviewIdParams, updateReviewBody } from './reviews.schemas.js'
import { createReview, deleteReview, listMyReviews, updateReview } from './reviews.service.js'

export const reviewsRouter = Router()

reviewsRouter.use(auth, requireRole('camper'))

reviewsRouter.get('/', async (req, res) => {
  res.json(await listMyReviews(req.user!.id))
})

reviewsRouter.post('/', validate({ body: createReviewBody }), async (req, res) => {
  res.status(201).json(await createReview(req.user!.id, req.body))
})

reviewsRouter.put('/:id', validate({ params: reviewIdParams, body: updateReviewBody }), async (req, res) => {
  res.json(await updateReview(req.user!.id, req.params.id as string, req.body))
})

reviewsRouter.delete('/:id', validate({ params: reviewIdParams }), async (req, res) => {
  res.json(await deleteReview(req.user!.id, req.params.id as string))
})
