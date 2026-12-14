import { Router } from 'express'
import { getCampsiteDetail, getFilterOptions, getHome, listCampsites } from './campsites.service.js'

export const publicCampsitesRouter = Router()

publicCampsitesRouter.get('/', async (req, res) => {
  const filters = Object.fromEntries(
    Object.entries(req.query).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : undefined,
    ]),
  )

  res.json(await listCampsites(filters))
})

publicCampsitesRouter.get('/options', async (_req, res) => {
  res.json(await getFilterOptions())
})

publicCampsitesRouter.get('/home', async (_req, res) => {
  res.json(await getHome())
})

publicCampsitesRouter.get('/:id', async (req, res) => {
  const month = typeof req.query.month === 'string'
    ? req.query.month
    : new Date().toISOString().slice(0, 7)

  res.json(await getCampsiteDetail(req.params.id as string, month))
})
