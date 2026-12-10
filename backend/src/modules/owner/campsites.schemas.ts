import { z } from 'zod'

export const campsiteIdParams = z.object({ id: z.string().uuid() })

export const setActiveBody = z.object({ isActive: z.boolean() })

export const campsiteViewQuery = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })

export const campsiteDayParams = z.object({ id: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })

export const campsiteReviewParams = z.object({ id: z.string().uuid(), reviewId: z.string().uuid() })

export const ownerReplyBody = z.object({ text: z.string().trim().min(1).max(2000) })

export const ownerFlagBody = z.object({ reason: z.string().trim().min(1).max(2000) })

export const daySettingsBody = z.object({ capacityOverride: z.number().int().min(0).nullable(), isClosed: z.boolean() })

export const CATEGORIES = ['forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly'] as const

// Two shapes in one array: a photo already in Storage (referenced by path) or a brand-new one
// sent as base64 bytes right in this request — the service uploads it only after every other
// field and every other photo in the batch has already passed validation (see campsites.service.ts).
const existingPhotoSchema = z.object({
  kind: z.literal('existing'),
  path: z.string().min(1),
  isCover: z.boolean(),
  sortOrder: z.number().int().min(0),
})

const newPhotoSchema = z.object({
  kind: z.literal('new'),
  data: z.string().min(1),
  isCover: z.boolean(),
  sortOrder: z.number().int().min(0),
})

const photoSchema = z.discriminatedUnion('kind', [existingPhotoSchema, newPhotoSchema])

const stayOptionSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  priceVnd: z.number().int().min(0),
  sortOrder: z.number().int().min(0),
})

const nearbyPlaceSchema = z.object({
  name: z.string().min(1),
  distanceLabel: z.string().min(1),
})

// listingStatus accepts all three DB values (not just draft/listed) so the service can reject
// 'hidden' with a 403 ("only an admin can hide a listing") instead of zod rejecting it with a 400.
export const campsiteBody = z.object({
  name: z.string().min(1),
  province: z.string().min(1),
  district: z.string().optional(),
  address: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  category: z.enum(CATEGORIES),
  description: z.string().optional().default(''),
  areaHa: z.number().positive().optional(),
  basePriceVnd: z.number().int().min(0),
  maxCapacity: z.number().int().positive(),
  services: z.array(z.string()).optional().default([]),
  listingStatus: z.enum(['draft', 'listed', 'hidden']),
  amenityIds: z.array(z.number().int()).optional().default([]),
  photos: z.array(photoSchema).max(10).optional().default([]),
  stayOptions: z.array(stayOptionSchema).optional().default([]),
  nearbyPlaces: z.array(nearbyPlaceSchema).optional().default([]),
})
