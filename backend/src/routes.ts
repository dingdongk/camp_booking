import { Router } from 'express'
import { auth } from './middleware/auth.js'
import { adminAnnouncementsRouter, announcementFeedRouter } from './modules/admin/announcements.routes.js'
import { adminCampsitesRouter } from './modules/admin/campsites.routes.js'
import { adminDashboardRouter } from './modules/admin/dashboard.routes.js'
import { adminQueueRouter } from './modules/admin/queue.routes.js'
import { adminReportsRouter } from './modules/admin/reports.routes.js'
import { adminReviewsRouter } from './modules/admin/reviews.routes.js'
import { adminUsersRouter } from './modules/admin/users.routes.js'
import { adminVerificationRouter } from './modules/admin/verification.routes.js'
import { authRouter } from './modules/auth/routes.js'
import { bookingsRouter } from './modules/bookings/routes.js'
import { chatRouter, guestChatRouter } from './modules/chat/routes.js'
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
apiRouter.use('/admin/dashboard', adminDashboardRouter)
apiRouter.use('/admin/queue-unread', adminQueueRouter)
apiRouter.use('/admin/announcements', adminAnnouncementsRouter)
apiRouter.use('/admin/campsites', adminCampsitesRouter)
apiRouter.use('/admin/users', adminUsersRouter)
apiRouter.use('/admin/reports', adminReportsRouter)
apiRouter.use('/admin/reviews', adminReviewsRouter)
apiRouter.use('/admin/verification', adminVerificationRouter)
apiRouter.use('/files', filesRouter)
apiRouter.use('/bookings', bookingsRouter)
apiRouter.use('/chat', chatRouter)
apiRouter.use('/chat', guestChatRouter)
apiRouter.use('/owner/campsites', campsitesRouter)
apiRouter.use('/owner/campsites', ownerVerificationRouter)
apiRouter.use('/owner/bookings', ownerBookingsRouter)
apiRouter.use('/owner/checkin', ownerCheckinRouter)
apiRouter.use('/owner/dashboard', ownerDashboardRouter)
apiRouter.use('/files', filesRouter)
apiRouter.use('/campsites', publicCampsitesRouter)

apiRouter.use('/me/bookings', camperBookingsRouter)
apiRouter.use('/me/favorites', favoritesRouter)
apiRouter.use('/me/reviews', reviewsRouter)
apiRouter.use('/me/reports', reportsRouter)
apiRouter.use('/me/announcements', announcementFeedRouter)

apiRouter.get('/me', auth, (req, res) => {
  res.json(req.user)
})

apiRouter.use('/me', profileRouter)