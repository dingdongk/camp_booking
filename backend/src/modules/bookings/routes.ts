import { Router } from 'express'
import { validate } from '../../middleware/validate.js'
import { createBookingBody } from './schemas.js'
import { createTestBooking } from './service.js'

export const bookingsRouter = Router()

bookingsRouter.post('/', validate({ body: createBookingBody }), async (req, res) => {
  res.status(201).json(await createTestBooking(req.body))
})
