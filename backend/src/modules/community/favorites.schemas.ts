import { z } from 'zod'

export const campsiteIdParams = z.object({
  campsiteId: z.string().uuid(),
})

export const addFavoriteBody = z.object({
  campsiteId: z.string().uuid(),
})
