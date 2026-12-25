import { api } from './client'

export type CamperProfile = {
  name: string; dob: string; email: string; phone: string; city: string; bio: string; since: string; notifications: string[]
}

export type CamperProfileInput = Pick<CamperProfile, 'name' | 'dob' | 'phone' | 'city' | 'bio'>

export function getCamperProfile(): Promise<CamperProfile> {
  return api('/me/profile')
}

export function saveCamperProfile(body: CamperProfileInput): Promise<CamperProfile> {
  return api('/me/profile', { method: 'PUT', body: JSON.stringify(body) })
}

export function saveCamperAvatar(data: string): Promise<{ avatarUrl: string }> {
  return api('/me/profile/avatar', { method: 'PUT', body: JSON.stringify({ data }) })
}

export function saveCamperPreferences(notifications: string[]): Promise<{ notifications: string[] }> {
  return api('/me/profile/notifications', { method: 'PUT', body: JSON.stringify({ notifications }) })
}

export type OwnerProfile = {
  biz: string; name: string; email: string; phone: string; addr: string; tax: string; about: string
  notifications: string[]; logoUrl: string | null; memberSince: string
}

export async function getOwnerProfile(): Promise<OwnerProfile> {
  return api('/me/owner-profile')
}

export async function saveOwnerProfile(body: {
  fullName: string; phone?: string; businessName: string; businessAddress?: string; taxCode?: string; about?: string
  notifications: string[]; logo?: { data: string }
}): Promise<OwnerProfile> {
  return api('/me/owner-profile', { method: 'PUT', body: JSON.stringify(body) })
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api('/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) })
}
