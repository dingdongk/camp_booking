import { getAccessToken } from '../auth/session'

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api/v1'

export function fileUrl(bucket: string, path: string): string {
  return `${BASE_URL}/files/${bucket}/${path}`
}

export async function fetchPrivateFile(bucket: string, path: string): Promise<Blob> {
  const token = getAccessToken()
  const res = await fetch(fileUrl(bucket, path), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  })
  if (!res.ok) throw new Error('Could not load this file.')
  return res.blob()
}
