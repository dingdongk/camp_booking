// Remaining Admin list functions use placeholders until their APIs are implemented.
import type { Announcement, ListingStatus, Review, UserRole, VerificationRequest, VerificationStatus } from '../types/models'
import { api } from './client'

type AdminDashboard = {
  users: number
  campers: number
  owners: number
  sites: number
  approved: number
  bookings: number
  pendingVerifications: number
  openReports: number
  flaggedReviews: number
  draftAnnouncements: number
  oldestVerification: { date: string; site: string } | null
  latestReport: { cat: string; site: string } | null
  chart: [string, number][]
  bookingStatus: { label: string; color: string; n: number; pct: number }[]
  activity: { text: string; when: string; state: 'current' | 'todo' | 'done' }[]
}

export function getAdminDashboard(): Promise<AdminDashboard> {
  return api<AdminDashboard>('/admin/dashboard')
}

export type AdminUserStatus = 'active' | 'suspended'
export type AdminUserFields = { name: string; email: string; phone: string; role: UserRole; status: AdminUserStatus }
export type AdminUser = AdminUserFields & { id: string; joined: string; lastSeen: string | null }
export type AdminUserFilters = { q?: string; role?: UserRole; status?: AdminUserStatus; page: number }

export function listUsers(filters: AdminUserFilters) {
  const params = new URLSearchParams({ page: String(filters.page) })
  if (filters.q) params.set('q', filters.q)
  if (filters.role) params.set('role', filters.role)
  if (filters.status) params.set('status', filters.status)
  return api<{ users: AdminUser[]; matching: number; total: number; suspended: number; pageSize: number }>(`/admin/users?${params}`)
}

export function getAdminUser(id: string): Promise<AdminUser> {
  return api(`/admin/users/${id}`)
}

export function createAdminUser(fields: AdminUserFields & { password: string }): Promise<{ id: string }> {
  return api('/admin/users', { method: 'POST', body: JSON.stringify(fields) })
}

export function editAdminUser(id: string, fields: Partial<AdminUserFields>): Promise<void> {
  return api(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(fields) })
}

export function deleteAdminUser(id: string): Promise<void> {
  return api(`/admin/users/${id}`, { method: 'DELETE' })
}

export type AdminCampsiteCategory = 'forest_mountain' | 'beachfront' | 'lakeside' | 'glamping' | 'family_friendly'

export type AdminCampsiteFields = {
  name: string
  prov: string
  addr: string
  district: string
  desc: string
  cat: AdminCampsiteCategory
  lat: number
  lng: number
  price: number
  cap: number
}

export type AdminCampsite = AdminCampsiteFields & {
  id: string
  ownerId: string
  owner: string
  listing: ListingStatus
  ver: VerificationStatus
  active: boolean
  rating: number
  nrev: number
  hasBookings: boolean
}

export function listAllCampsites(): Promise<AdminCampsite[]> {
  return api('/admin/campsites')
}

export function getAdminCampsite(id: string): Promise<AdminCampsite> {
  return api(`/admin/campsites/${id}`)
}

export function editAdminCampsite(id: string, fields: Partial<AdminCampsiteFields>): Promise<void> {
  return api(`/admin/campsites/${id}`, { method: 'PATCH', body: JSON.stringify(fields) })
}

export function setAdminCampsiteListing(id: string, listing: ListingStatus): Promise<void> {
  return api(`/admin/campsites/${id}/listing`, { method: 'PATCH', body: JSON.stringify({ listing }) })
}

export function deleteAdminCampsite(id: string): Promise<void> {
  return api(`/admin/campsites/${id}`, { method: 'DELETE' })
}

type AdminVerificationRequest = VerificationRequest & {
  siteName: string
  prov: string
  ownerName: string
  ownerEmail: string
  canReview: boolean
}

export type ReviewVerification =
  | { status: 'approved'; expectedStatus: 'pending' }
  | { status: 'rejected'; expectedStatus: 'pending'; reason: string }
  | { status: 'pending'; expectedStatus: 'approved' | 'rejected' }

export function listVerificationRequests(): Promise<AdminVerificationRequest[]> {
  return api<AdminVerificationRequest[]>('/admin/verification')
}

export function reviewVerification(id: string, decision: ReviewVerification): Promise<void> {
  return api<void>(`/admin/verification/${id}`, { method: 'PATCH', body: JSON.stringify(decision) })
}

export type AdminReport = {
  id: string
  ref: string
  siteId: string
  siteName: string
  listing: ListingStatus
  owner: string
  reporter: string
  reporterEmail: string
  category: 'inactive' | 'overcrowding' | 'inaccurate_info' | 'other'
  date: string
  status: 'pending' | 'info_requested' | 'resolved' | 'rejected'
  evidencePath: string | null
  text: string
  reply: string | null
}

export type AdminReportAction =
  | { action: 'resolve'; expectedStatus: 'pending' | 'info_requested'; note?: string }
  | { action: 'reject'; expectedStatus: 'pending' | 'info_requested'; note: string }
  | { action: 'request_info'; expectedStatus: 'pending'; note: string }
  | { action: 'hide' }

export function listReports(): Promise<AdminReport[]> {
  return api('/admin/reports')
}

export function handleAdminReport(id: string, decision: AdminReportAction): Promise<void> {
  return api(`/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify(decision) })
}

export type AdminReview = Pick<Review, 'id' | 'rating' | 'clean' | 'infra' | 'date' | 'status' | 'flagged' | 'text'> & {
  siteName: string
  prov: string
  author: string
  email: string
  bookingRef: string
  verifiedBooking: boolean
  flagReason: string | null
  moderationNote: string | null
  version: string
}

export type AdminReviewAction = 'hide' | 'restore' | 'dismiss_flag'

export function listReviews(): Promise<AdminReview[]> {
  return api('/admin/reviews')
}

export function moderateAdminReview(review: Pick<AdminReview, 'id' | 'version'>, action: AdminReviewAction): Promise<void> {
  return api(`/admin/reviews/${review.id}`, { method: 'PATCH', body: JSON.stringify({ version: review.version, action }) })
}

export async function listAnnouncements(): Promise<Announcement[]> {
  return []
}
