import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { getDashboard } from './dashboard.service.js'

export const ownerDashboardRouter = Router()

ownerDashboardRouter.use(auth, requireRole('owner'))

ownerDashboardRouter.get('/', async (req, res) => {
  res.json(await getDashboard(req.user!.id))
})
