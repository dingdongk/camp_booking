import { z } from 'zod'
import { CATEGORIES } from '../owner/campsites.schemas.js'

const listing = z.enum(['listed', 'draft', 'hidden'])
const verification = z.enum(['none', 'pending', 'approved', 'rejected'])
const pgInteger = z.number().int().max(2147483647)
const fields = {
  name: z.string().trim().min(1).max(200),
  prov: z.string().trim().min(1).max(120),
  addr: z.string().trim().min(1).max(500),
  district: z.string().trim().max(120),
  desc: z.string().trim().max(10000),
  cat: z.enum(CATEGORIES),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  price: pgInteger.min(0),
  cap: pgInteger.min(1),
}

export const adminCampsiteParams = z.object({ id: z.uuid() })
export const adminCampsiteQuery = z.object({ q: z.string().trim().max(200).optional(), listing: listing.optional(), verification: verification.optional() })
export const adminCampsiteEdit = z.strictObject(fields).partial()
  .refine((fields) => Object.keys(fields).length > 0, 'At least one campsite field is required.')
export const adminCampsiteListing = z.strictObject({ listing })
export const adminCampsiteView = z.object({
  ...fields,
  id: z.uuid(),
  ownerId: z.uuid(),
  owner: z.string(),
  listing,
  ver: verification,
  active: z.boolean(),
  rating: z.number(),
  nrev: z.number().int(),
  hasBookings: z.boolean(),
})

export type AdminCampsiteView = z.infer<typeof adminCampsiteView>
export type AdminCampsiteQuery = z.infer<typeof adminCampsiteQuery>
export type AdminCampsiteEdit = z.infer<typeof adminCampsiteEdit>
export type AdminCampsiteListing = z.infer<typeof adminCampsiteListing>['listing']
