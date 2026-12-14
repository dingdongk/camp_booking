import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { requireRole } from '../../middleware/requireRole.js'
import { validate } from '../../middleware/validate.js'
import { adminUserCreate, adminUserEdit, adminUserParams, adminUserQuery } from './users.schemas.js'
import { createAdminUser, deleteAdminUser, editAdminUser, getAdminUser, listAdminUsers } from './users.service.js'

export const adminUsersRouter = Router()
adminUsersRouter.use(auth, requireRole('admin'))

adminUsersRouter.get('/', validate({ query: adminUserQuery }), async (req, res) => {
  res.json(await listAdminUsers(adminUserQuery.parse(req.query)))
})
adminUsersRouter.post('/', validate({ body: adminUserCreate }), async (req, res) => {
  res.status(201).json(await createAdminUser(req.user!.id, req.body))
})
adminUsersRouter.get('/:id', validate({ params: adminUserParams }), async (req, res) => {
  res.json(await getAdminUser(req.params.id as string))
})
adminUsersRouter.patch('/:id', validate({ params: adminUserParams, body: adminUserEdit }), async (req, res) => {
  await editAdminUser(req.user!.id, req.params.id as string, req.body)
  res.sendStatus(204)
})
adminUsersRouter.delete('/:id', validate({ params: adminUserParams }), async (req, res) => {
  await deleteAdminUser(req.user!.id, req.params.id as string)
  res.sendStatus(204)
})
