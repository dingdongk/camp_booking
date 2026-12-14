import { Router } from 'express'
import { auth, optionalProfile } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { addFavoriteBody, campsiteIdParams } from './favorites.schemas.js'
import { addFavorite, getFavoriteIds, listFavorites, removeFavorite } from './favorites.service.js'

export const favoritesRouter = Router()

favoritesRouter.get('/ids', async (req, res) => {
  const user = await optionalProfile(req)
  res.json(user?.role === 'camper' ? await getFavoriteIds(user.id) : [])
})

favoritesRouter.get('/', async (req, res) => {
  const user = await optionalProfile(req)
  res.json(user?.role === 'camper' ? await listFavorites(user.id) : [])
})

favoritesRouter.post('/', auth, requireRole('camper'), validate({ body: addFavoriteBody }), async (req, res) => {
  await addFavorite(req.user!.id, req.body.campsiteId)
  res.json({ ok: true })
})

favoritesRouter.delete('/:campsiteId', auth, requireRole('camper'), validate({ params: campsiteIdParams }), async (req, res) => {
  await removeFavorite(req.user!.id, req.params.campsiteId as string)
  res.json({ ok: true })
})
