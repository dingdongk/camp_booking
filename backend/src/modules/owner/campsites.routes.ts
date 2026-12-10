import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { campsiteBody, campsiteDayParams, campsiteIdParams, campsiteReviewParams, campsiteViewQuery, daySettingsBody, ownerFlagBody, ownerReplyBody, setActiveBody } from './campsites.schemas.js'
import {
  confirmAllActive,
  createCampsite,
  deleteCampsite,
  flagReview,
  getCalendar,
  getCampsite,
  getCampsiteView,
  getOptions,
  listCampsites,
  replyToReview,
  setActive,
  setDaySettings,
  updateCampsite,
} from './campsites.service.js'

export const campsitesRouter = Router()

campsitesRouter.use(auth, requireRole('owner'))

campsitesRouter.get('/', async (req, res) => {
  res.json(await listCampsites(req.user!.id))
})

// Must come before '/:id' or 'options' would be parsed as an id.
campsitesRouter.get('/options', async (_req, res) => {
  res.json(await getOptions())
})

campsitesRouter.post('/confirm-active', async (req, res) => {
  res.json(await confirmAllActive(req.user!.id))
})

campsitesRouter.patch('/:id/active', validate({ params: campsiteIdParams, body: setActiveBody }), async (req, res) => {
  await setActive(req.user!.id, req.params.id as string, req.body.isActive)
  res.json({ ok: true })
})

campsitesRouter.get('/:id', validate({ params: campsiteIdParams }), async (req, res) => {
  res.json(await getCampsite(req.user!.id, req.params.id as string))
})

// Owner-only self-preview (see campsite-owner-view.md) - never the public detail page.
campsitesRouter.get('/:id/view', validate({ params: campsiteIdParams, query: campsiteViewQuery }), async (req, res) => {
  res.json(await getCampsiteView(req.user!.id, req.params.id as string, req.query.month as string))
})

campsitesRouter.get('/:id/calendar', validate({ params: campsiteIdParams, query: campsiteViewQuery }), async (req, res) => {
  res.json(await getCalendar(req.user!.id, req.params.id as string, req.query.month as string))
})

campsitesRouter.put('/:id/days/:date', validate({ params: campsiteDayParams, body: daySettingsBody }), async (req, res) => {
  await setDaySettings(req.user!.id, req.params.id as string, req.params.date as string, req.body.capacityOverride, req.body.isClosed)
  res.json({ ok: true })
})

campsitesRouter.post('/', validate({ body: campsiteBody }), async (req, res) => {
  res.status(201).json(await createCampsite(req.user!.id, req.body))
})

campsitesRouter.put('/:id', validate({ params: campsiteIdParams, body: campsiteBody }), async (req, res) => {
  res.json({ ok: true, ...(await updateCampsite(req.user!.id, req.params.id as string, req.body)) })
})

campsitesRouter.delete('/:id', validate({ params: campsiteIdParams }), async (req, res) => {
  await deleteCampsite(req.user!.id, req.params.id as string)
  res.json({ ok: true })
})

campsitesRouter.patch('/:id/reviews/:reviewId/reply', validate({ params: campsiteReviewParams, body: ownerReplyBody }), async (req, res) => {
  await replyToReview(req.user!.id, req.params.id as string, req.params.reviewId as string, req.body.text)
  res.json({ ok: true })
})

campsitesRouter.patch('/:id/reviews/:reviewId/flag', validate({ params: campsiteReviewParams, body: ownerFlagBody }), async (req, res) => {
  await flagReview(req.user!.id, req.params.id as string, req.params.reviewId as string, req.body.reason)
  res.json({ ok: true })
})
