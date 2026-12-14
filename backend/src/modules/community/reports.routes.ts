import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { createReportBody } from './reports.schemas.js'
import { createReport, listMyReports } from './reports.service.js'

export const reportsRouter = Router()

reportsRouter.use(auth, requireRole('camper'))

reportsRouter.get('/', async (req, res) => {
  res.json(await listMyReports(req.user!.id))
})

reportsRouter.post('/', validate({ body: createReportBody }), async (req, res) => {
  res.status(201).json(await createReport(req.user!.id, req.body))
})
