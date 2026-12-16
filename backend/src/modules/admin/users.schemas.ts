import { z } from 'zod'

const role = z.enum(['camper', 'owner', 'admin'])
const status = z.enum(['active', 'suspended'])
const fields = {
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(40),
  role,
  status,
}

export const adminUserParams = z.object({ id: z.uuid() })
export const adminUserQuery = z.object({
  q: z.string().trim().max(160).optional(),
  role: role.optional(),
  status: status.optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
})
export const adminUserCreate = z.strictObject({
  ...fields,
  phone: fields.phone.optional(),
  status: status.default('active'),
  password: z.string().min(8).max(72),
})
export const adminUserEdit = z.strictObject(fields).partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one user field is required.')

export const adminUserView = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  role,
  status,
  joined: z.iso.datetime(),
  lastSeen: z.iso.datetime().nullable(),
})
export const adminUsersList = z.object({
  users: z.array(adminUserView),
  matching: z.number().int(),
  total: z.number().int(),
  suspended: z.number().int(),
  pageSize: z.number().int(),
})

export type AdminUser = z.infer<typeof adminUserView>
export type AdminUserCreate = z.infer<typeof adminUserCreate>
export type AdminUserEdit = z.infer<typeof adminUserEdit>
export type AdminUserQuery = z.infer<typeof adminUserQuery>
