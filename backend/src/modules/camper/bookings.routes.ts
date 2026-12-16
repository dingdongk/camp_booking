import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { bookingIdParams, createBookingBody } from './bookings.schemas.js'
import { cancelMyBooking, confirmArrival, createMyBooking, getMyBookingDetail, listMyBookings } from './bookings.service.js'

export const camperBookingsRouter = Router()

camperBookingsRouter.use(auth, requireRole('camper'))

camperBookingsRouter.get('/', async (req, res) => {
  res.json(await listMyBookings(req.user!.id))
})

camperBookingsRouter.post('/', validate({ body: createBookingBody }), async (req, res) => {
  const booking = await createMyBooking(req.user!.id, req.body)
  res.status(201).json(booking)
})

camperBookingsRouter.get('/:id', validate({ params: bookingIdParams }), async (req, res) => {
  res.json(await getMyBookingDetail(req.user!.id, req.params.id as string))
})

camperBookingsRouter.post('/:id/cancel', validate({ params: bookingIdParams }), async (req, res) => {
  await cancelMyBooking(req.user!.id, req.params.id as string)
  res.json({ ok: true })
})

camperBookingsRouter.post('/:id/arrive', validate({ params: bookingIdParams }), async (req, res) => {
  await confirmArrival(req.user!.id, req.params.id as string)
  res.json({ ok: true })
})