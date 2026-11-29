import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { bookingIdParams, bookingListQuery, checkinQuery, reasonBody } from './bookings.schemas.js'
import { acceptBooking, cancelBooking, checkInBooking, getBookingDetail, getCheckinDesk, listBookings, rejectBooking } from './bookings.service.js'

export const ownerBookingsRouter = Router()
export const ownerCheckinRouter = Router()

ownerCheckinRouter.use(auth, requireRole('owner'))
ownerCheckinRouter.get('/', validate({ query: checkinQuery }), async (req, res) => {
  res.json(await getCheckinDesk(req.user!.id, req.query.date as string | undefined))
})

ownerBookingsRouter.use(auth, requireRole('owner'))

ownerBookingsRouter.get('/', validate({ query: bookingListQuery }), async (req, res) => {
  res.json(await listBookings(req.user!.id, req.query as Record<string, string>))
})

ownerBookingsRouter.get('/:id', validate({ params: bookingIdParams }), async (req, res) => {
  res.json(await getBookingDetail(req.user!.id, req.params.id as string))
})

ownerBookingsRouter.post('/:id/accept', validate({ params: bookingIdParams }), async (req, res) => {
  await acceptBooking(req.user!.id, req.params.id as string)
  res.json({ ok: true })
})

ownerBookingsRouter.post('/:id/reject', validate({ params: bookingIdParams, body: reasonBody }), async (req, res) => {
  await rejectBooking(req.user!.id, req.params.id as string, req.body.reason)
  res.json({ ok: true })
})

ownerBookingsRouter.post('/:id/check-in', validate({ params: bookingIdParams }), async (req, res) => {
  await checkInBooking(req.user!.id, req.params.id as string)
  res.json({ ok: true })
})

ownerBookingsRouter.post('/:id/cancel', validate({ params: bookingIdParams, body: reasonBody }), async (req, res) => {
  await cancelBooking(req.user!.id, req.params.id as string, req.body.reason)
  res.json({ ok: true })
})
