import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { createReportBody, reportIdParams } from './reports.schemas.js'
import { createReport, listMyReports, withdrawMyReport } from './reports.service.js'

export const reportsRouter = Router()

reportsRouter.use(auth, requireRole('camper'))

reportsRouter.get('/', async (req, res) => {
  res.json(await listMyReports(req.user!.id))
})

reportsRouter.patch('/:id/withdraw', validate({ params: reportIdParams }), async (req, res) => {
  await withdrawMyReport(req.user!.id, req.params.id as string)
  res.sendStatus(204)
})

reportsRouter.post('/', validate({ body: createReportBody }), async (req, res) => {
  res.status(201).json(await createReport(req.user!.id, req.body))
})
