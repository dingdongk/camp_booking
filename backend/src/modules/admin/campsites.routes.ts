import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { adminCampsiteEdit, adminCampsiteListing, adminCampsiteParams, adminCampsiteQuery } from './campsites.schemas.js'
import { deleteAdminCampsite, getAdminCampsite, listAdminCampsites, setAdminCampsiteListing, updateAdminCampsite } from './campsites.service.js'

export const adminCampsitesRouter = Router()
adminCampsitesRouter.use(auth, requireRole('admin'))

adminCampsitesRouter.get('/', validate({ query: adminCampsiteQuery }), async (req, res) => {
  res.json(await listAdminCampsites(adminCampsiteQuery.parse(req.query)))
})
adminCampsitesRouter.get('/:id', validate({ params: adminCampsiteParams }), async (req, res) => {
  res.json(await getAdminCampsite(req.params.id as string))
})
adminCampsitesRouter.patch('/:id', validate({ params: adminCampsiteParams, body: adminCampsiteEdit }), async (req, res) => {
  await updateAdminCampsite(req.params.id as string, req.body)
  res.sendStatus(204)
})
adminCampsitesRouter.patch('/:id/listing', validate({ params: adminCampsiteParams, body: adminCampsiteListing }), async (req, res) => {
  await setAdminCampsiteListing(req.params.id as string, req.body.listing)
  res.sendStatus(204)
})
adminCampsitesRouter.delete('/:id', validate({ params: adminCampsiteParams }), async (req, res) => {
  await deleteAdminCampsite(req.params.id as string)
  res.sendStatus(204)
})
