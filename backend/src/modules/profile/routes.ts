import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { saveCamperAvatar } from './avatar.js'
import { camperAvatarBody, camperPreferencesBody, camperProfileBody, changePasswordBody, ownerProfileBody } from './schemas.js'
import { changePassword, getCamperProfile, getOwnerProfile, saveCamperPreferences, saveCamperProfile, saveOwnerProfile } from './service.js'

export const profileRouter = Router()

profileRouter.use(auth)

profileRouter.get('/profile', requireRole('camper'), async (req, res) => {
  res.json(await getCamperProfile(req.user!.id))
})

profileRouter.put('/profile', requireRole('camper'), validate({ body: camperProfileBody }), async (req, res) => {
  res.json(await saveCamperProfile(req.user!.id, req.body))
})

profileRouter.put('/profile/avatar', requireRole('camper'), validate({ body: camperAvatarBody }), async (req, res) => {
  res.json(await saveCamperAvatar(req.user!.id, req.body.data))
})

profileRouter.put('/profile/notifications', requireRole('camper'), validate({ body: camperPreferencesBody }), async (req, res) => {
  res.json(await saveCamperPreferences(req.user!.id, req.body.notifications))
})

profileRouter.get('/owner-profile', requireRole('owner'), async (req, res) => {
  res.json(await getOwnerProfile(req.user!.id))
})

profileRouter.put('/owner-profile', requireRole('owner'), validate({ body: ownerProfileBody }), async (req, res) => {
  res.json(await saveOwnerProfile(req.user!.id, req.body))
})

profileRouter.post('/password', validate({ body: changePasswordBody }), async (req, res) => {
  await changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword)
  res.json({ ok: true })
})
