import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { adminReportAction, adminReportParams } from './reports.schemas.js'
import { handleAdminReport, listAdminReports } from './reports.service.js'

export const adminReportsRouter = Router()
adminReportsRouter.use(auth, requireRole('admin'))

adminReportsRouter.get('/', async (_req, res) => {
  res.json(await listAdminReports())
})

adminReportsRouter.patch('/:id', validate({ params: adminReportParams, body: adminReportAction }), async (req, res) => {
  await handleAdminReport(req.user!.id, req.params.id as string, req.body)
  res.sendStatus(204)
})
