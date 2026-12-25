import type { Announcement } from '../types/models'
import { api } from './client'

export type AnnouncementInput = Pick<Announcement, 'title' | 'body' | 'audience' | 'status'>

export const ANNOUNCEMENT_AUDIENCES: Record<Announcement['audience'], string> = {
  all: 'All users',
  campers: 'Campers',
  owners: 'Campsite owners',
}

export function listAnnouncements(): Promise<Announcement[]> {
  return api('/admin/announcements')
}

export function saveAnnouncement(id: string | null, input: AnnouncementInput): Promise<Announcement> {
  return api(id ? `/admin/announcements/${id}` : '/admin/announcements', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(input),
  })
}

export function setAnnouncementStatus(id: string, status: Announcement['status']): Promise<Announcement> {
  return api(`/admin/announcements/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
}

export function deleteAnnouncement(id: string): Promise<void> {
  return api(`/admin/announcements/${id}`, { method: 'DELETE' })
}

export type PublishedAnnouncement = Pick<Announcement, 'id' | 'title' | 'body' | 'publishedAt'> & {
  isRead: boolean
  kind: 'announcement' | 'verification_decision' | 'report_status' | 'report_listing_hidden' | 'booking_status'
  actionUrl: string | null
}

export function listPublishedAnnouncements(): Promise<PublishedAnnouncement[]> {
  return api('/me/announcements')
}

export function markAnnouncementRead(id: string): Promise<void> {
  const path = id.startsWith('notification-') ? `personal/${id.slice('notification-'.length)}` : id
  return api(`/me/announcements/${path}/read`, { method: 'PUT' })
}
