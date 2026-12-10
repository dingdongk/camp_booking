import { Router } from 'express'
import { auth } from './middleware/auth.js'
import { authRouter } from './modules/auth/routes.js'
import { ownerBookingsRouter, ownerCheckinRouter } from './modules/owner/bookings.routes.js'
import { campsitesRouter } from './modules/owner/campsites.routes.js'
import { ownerDashboardRouter } from './modules/owner/dashboard.routes.js'
import { ownerVerificationRouter } from './modules/owner/verification.routes.js'
import { profileRouter } from './modules/profile/routes.js'
import { filesRouter } from './modules/uploads/routes.js'
import { camperBookingsRouter } from './modules/camper/bookings.routes.js'
import { publicCampsitesRouter } from './modules/campsites/campsites.routes.js'
import { favoritesRouter } from './modules/community/favorites.routes.js'
import { reviewsRouter } from './modules/community/reviews.routes.js'
import { reportsRouter } from './modules/community/reports.routes.js'

export const apiRouter = Router()

apiRouter.use('/auth', authRouter)
apiRouter.use('/files', filesRouter)
apiRouter.use('/owner/campsites', campsitesRouter)
apiRouter.use('/owner/campsites', ownerVerificationRouter)
apiRouter.use('/owner/bookings', ownerBookingsRouter)
apiRouter.use('/owner/checkin', ownerCheckinRouter)
apiRouter.use('/owner/dashboard', ownerDashboardRouter)
apiRouter.use('/files', filesRouter)
apiRouter.use('/campsites', publicCampsitesRouter)

// Must come before the '/me' mount below: profileRouter's own auth middleware would otherwise
// run a second time for an exact GET /me request falling through from an unmatched sub-route.
apiRouter.use('/me/bookings', camperBookingsRouter)
apiRouter.use('/me/favorites', favoritesRouter)
apiRouter.use('/me/reviews', reviewsRouter)
apiRouter.use('/me/reports', reportsRouter)

apiRouter.get('/me', auth, (req, res) => {
  res.json(req.user)
})

apiRouter.use('/me', profileRouter)