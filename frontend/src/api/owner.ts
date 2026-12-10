// Mock implementation, except getCampsiteForm/saveCampsite/deleteCampsite (WP06, real API).
// The functions below have no backend yet (see remove-all-mocks-master-plan.md): their name,
// parameters and return type are the contract the real WP08/09/10/11/13 API must match - only
// their body changed, from fake records to an empty/zero result, so the frontend never shows
// fabricated data while that backend doesn't exist yet.
import { api } from './client'
import type { BookingStatus, BookingView, CalendarDay, ListingStatus, TimelineStep, VerificationRequest, VerificationStatus } from '../types/models'

export async function listMySiteOptions(): Promise<{ id: string; name: string }[]> {
  return []
}

export async function getOwnerDashboard(): Promise<{
  sites: {
    id: string; name: string; active: boolean; listing: ListingStatus; ver: VerificationStatus
    cap: number; prov: string; bookedWeek: number; closedDates: number; rating: number; nrev: number
  }[]
  pending: (BookingView & { placesLeft: number })[]
  confirmedCount: number
  guestsExpected: number
  occupancyPct: number
  arrivals: BookingView[]
  chart: [string, number][]
  activity: BookingView[]
  businessName: string
  confirmationDue: boolean
}> {
  return api('/owner/dashboard')
}

export type OwnerCampsiteSummary = {
  id: string
  name: string
  province: string
  address: string
  category: string
  categoryLabel: string
  basePriceVnd: number
  maxCapacity: number
  listingStatus: 'draft' | 'listed' | 'hidden'
  isActive: boolean
  verificationStatus: 'approved' | 'pending' | 'rejected' | 'none'
  isVerified: boolean
  activeConfirmedAt: string | null
  confirmDueAt: string | null
  coverPhotoUrl: string | null
  bookedTonight: number
}

export async function listOwnerCampsites() {
  return api<{ sites: OwnerCampsiteSummary[]; confirmedCount: number; lastConfirmed: string | null }>('/owner/campsites')
}

export async function setCampsiteActive(id: string, isActive: boolean): Promise<void> {
  await api(`/owner/campsites/${id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive }) })
}

export async function confirmAllActive(): Promise<{ confirmed: number }> {
  return api('/owner/campsites/confirm-active', { method: 'POST' })
}

export type CampsiteOptions = {
  provinces: string[]
  categories: { value: string; label: string }[]
  amenities: { facility: { id: number; name: string }[]; accessibility: { id: number; name: string }[] }
}

/** Sent to the backend: an unchanged photo referenced by its storage path, or a brand-new one
 * embedded as base64 bytes right in this request (see campsites.schemas.ts on the backend). */
export type CampsitePhotoInput =
  | { kind: 'existing'; path: string; isCover: boolean; sortOrder: number }
  | { kind: 'new'; data: string; isCover: boolean; sortOrder: number }

/** Returned by the backend: every photo, new or old, is by then a real Storage object with a url. */
export type CampsitePhoto = { path: string; url: string; isCover: boolean; sortOrder: number }

export type CampsiteStayOption = { name: string; description?: string; priceVnd: number; sortOrder: number }
export type CampsiteNearbyPlace = { name: string; distanceLabel: string }

export type CampsiteFull = {
  id: string
  name: string
  province: string
  district: string | null
  address: string
  latitude: number
  longitude: number
  category: string
  description: string
  areaHa: number | null
  basePriceVnd: number
  maxCapacity: number
  services: string[]
  listingStatus: 'draft' | 'listed' | 'hidden'
  amenityIds: number[]
  photos: CampsitePhoto[]
  stayOptions: CampsiteStayOption[]
  nearbyPlaces: CampsiteNearbyPlace[]
}

export type CampsiteFormData = Omit<CampsiteFull, 'id' | 'listingStatus' | 'photos'> & {
  listingStatus: 'draft' | 'listed'
  photos: CampsitePhotoInput[]
}

export type SkippedPhoto = { index: number; reason: string }

/** `docs` stays empty until verification (WP11) is wired to real data. */
export async function getCampsiteForm(id?: string) {
  const [options, site] = await Promise.all([
    api<CampsiteOptions>('/owner/campsites/options'),
    id ? api<CampsiteFull>(`/owner/campsites/${id}`) : Promise.resolve(null),
  ])
  return { site, docs: [] as { name: string; ext: string; meta: string; status: 'approved' | 'pending' | 'rejected' }[], options }
}

export async function saveCampsite(id: string | undefined, body: CampsiteFormData): Promise<{ id: string; skippedPhotos: SkippedPhoto[] }> {
  return id
    ? api<{ ok: true; skippedPhotos: SkippedPhoto[] }>(`/owner/campsites/${id}`, { method: 'PUT', body: JSON.stringify(body) }).then((r) => ({
        id,
        skippedPhotos: r.skippedPhotos,
      }))
    : api(`/owner/campsites`, { method: 'POST', body: JSON.stringify(body) })
}

export async function deleteCampsite(id: string): Promise<void> {
  await api(`/owner/campsites/${id}`, { method: 'DELETE' })
}

/** Only the fields AvailabilityPage.tsx reads — a real subset of the eventual BookingView[] (WP09). */
export type OwnerAvailabilityBooking = {
  id: string
  ref: string
  from: string
  to: string
  guests: number
  status: BookingStatus
  camper: { name: string }
}

export async function getOwnerAvailability(siteId: string | null, month: string): Promise<{
  sites: { id: string; name: string }[]
  site: { id: string; name: string; cap: number }
  days: CalendarDay[]
  closedCount: number
  bookings: OwnerAvailabilityBooking[]
}> {
  const { sites } = await listOwnerCampsites()
  const id = siteId ?? sites[0]?.id
  if (!id) return { sites: [], site: { id: '', name: '', cap: 0 }, days: [], closedCount: 0, bookings: [] }
  const calendar = await api<{
    site: { id: string; name: string; cap: number }
    days: CalendarDay[]
    closedCount: number
    bookings: OwnerAvailabilityBooking[]
  }>(`/owner/campsites/${id}/calendar?month=${month}`)
  return { sites: sites.map((s) => ({ id: s.id, name: s.name })), ...calendar }
}

export async function updateDaySettings(id: string, date: string, body: { capacityOverride: number | null; isClosed: boolean }): Promise<void> {
  await api(`/owner/campsites/${id}/days/${date}`, { method: 'PUT', body: JSON.stringify(body) })
}

export type OwnerBookingFilter = { status?: string; siteId?: string; from?: string; to?: string }

export async function listOwnerBookings(filter: OwnerBookingFilter = {}): Promise<BookingView[]> {
  const query = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => e[1] !== undefined))
  const qs = query.toString()
  return api(`/owner/bookings${qs ? `?${qs}` : ''}`)
}

export async function getOwnerBooking(id: string): Promise<{ booking: BookingView; timeline: TimelineStep[]; placesLeft: number }> {
  return api(`/owner/bookings/${id}`)
}

export type OwnerBookingAction = 'accept' | 'reject' | 'check-in' | 'cancel'

export async function ownerBookingAction(id: string, action: OwnerBookingAction, reason?: string): Promise<void> {
  await api(`/owner/bookings/${id}/${action}`, { method: 'POST', body: JSON.stringify(reason ? { reason } : {}) })
}

export async function getCheckinDesk(date?: string): Promise<{ date: string; arrivals: BookingView[]; inHouse: BookingView[]; departures: BookingView[] }> {
  return api(`/owner/checkin${date ? `?date=${date}` : ''}`)
}

export type VerificationDocInput = { docType: string; referenceNo?: string; fileName: string; data: string }

export async function getVerification(siteId: string | null): Promise<{
  sites: { id: string; name: string }[]
  site: { id: string; name: string }
  request: VerificationRequest | null
  nextReconfirmation: string | null
}> {
  const { sites } = await listOwnerCampsites()
  const id = siteId ?? sites[0]?.id
  if (!id) return { sites: [], site: { id: '', name: '' }, request: null, nextReconfirmation: null }
  const data = await api<{ request: VerificationRequest | null; nextReconfirmation: string | null }>(`/owner/campsites/${id}/verification`)
  return { sites: sites.map((s) => ({ id: s.id, name: s.name })), site: { id, name: sites.find((s) => s.id === id)?.name ?? '' }, ...data }
}

export async function submitVerification(campsiteId: string, documents: VerificationDocInput[], note?: string): Promise<void> {
  await api(`/owner/campsites/${campsiteId}/verification`, { method: 'POST', body: JSON.stringify({ documents, note }) })
}

export async function replyToReview(campsiteId: string, reviewId: string, text: string): Promise<void> {
  await api(`/owner/campsites/${campsiteId}/reviews/${reviewId}/reply`, { method: 'PATCH', body: JSON.stringify({ text }) })
}

export async function flagReview(campsiteId: string, reviewId: string, reason: string): Promise<void> {
  await api(`/owner/campsites/${campsiteId}/reviews/${reviewId}/flag`, { method: 'PATCH', body: JSON.stringify({ reason }) })
}

export async function getOwnerSiteCount(): Promise<number> {
  const { sites } = await listOwnerCampsites()
  return sites.length
}
