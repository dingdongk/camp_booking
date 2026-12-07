import { Router } from 'express'
import { auth } from './middleware/auth.js'
import { authRouter } from './modules/auth/routes.js'
import { bookingsRouter } from './modules/bookings/routes.js'
import { chatRouter } from './modules/chat/routes.js'
import { ownerBookingsRouter, ownerCheckinRouter } from './modules/owner/bookings.routes.js'
import { campsitesRouter } from './modules/owner/campsites.routes.js'
import { ownerDashboardRouter } from './modules/owner/dashboard.routes.js'
import { ownerVerificationRouter } from './modules/owner/verification.routes.js'
import { profileRouter } from './modules/profile/routes.js'
import { filesRouter } from './modules/uploads/routes.js'

export const apiRouter = Router()

apiRouter.use('/auth', authRouter)
apiRouter.use('/files', filesRouter)
apiRouter.use('/bookings', bookingsRouter)
apiRouter.use('/chat', chatRouter)
apiRouter.use('/owner/campsites', campsitesRouter)
apiRouter.use('/owner/campsites', ownerVerificationRouter)
apiRouter.use('/owner/bookings', ownerBookingsRouter)
apiRouter.use('/owner/checkin', ownerCheckinRouter)
apiRouter.use('/owner/dashboard', ownerDashboardRouter)

apiRouter.get('/me', auth, (req, res) => {
  res.json(req.user)
})

apiRouter.use('/me', profileRouter)
