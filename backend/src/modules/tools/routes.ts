import { Router } from 'express'
import { requireToolToken } from '../../middleware/toolAuth.js'
import { validate } from '../../middleware/validate.js'
import { availabilityQuery, campsiteIdParams, searchCampsitesQuery } from './schemas.js'
import { getAvailability, getCampsite, searchCampsites } from './service.js'

export const toolsRouter = Router()
toolsRouter.use(requireToolToken)

toolsRouter.get('/search-campsites', validate({ query: searchCampsitesQuery }), async (req, res) => {
  res.json(await searchCampsites(req.query as Record<string, string>))
})

toolsRouter.get('/campsites/:id', validate({ params: campsiteIdParams }), async (req, res) => {
  res.json(await getCampsite(req.params.id as string))
})

toolsRouter.get('/campsites/:id/availability', validate({ params: campsiteIdParams, query: availabilityQuery }), async (req, res) => {
  res.json(await getAvailability(req.params.id as string, req.query.from as string, req.query.to as string))
})
