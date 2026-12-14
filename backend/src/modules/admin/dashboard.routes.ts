import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { getAdminDashboard } from './dashboard.service.js'

export const adminDashboardRouter = Router()

adminDashboardRouter.get('/', auth, requireRole('admin'), async (_req, res) => {
  res.json(await getAdminDashboard())
})
