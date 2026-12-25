import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../api/client'

const QUEUES = ['users', 'campsites', 'verification', 'reports', 'reviews', 'announcements'] as const
type Queue = (typeof QUEUES)[number]
type Counts = Partial<Record<Queue, number>>

function isQueue(value: string): value is Queue {
  return QUEUES.some((queue) => queue === value)
}

export function useAdminQueueBadges(adminId: string | undefined) {
  const { pathname } = useLocation()
  const [summary, setSummary] = useState<{ adminId: string; counts: Counts } | null>(null)
  const segment = pathname.split('/')[2] ?? ''
  const active = isQueue(segment) ? segment : null

  useEffect(() => {
    if (!adminId) return
    let stale = false
    let generation = 0

    async function refresh() {
      const request = ++generation
      try {
        const counts = await api<Counts>('/admin/queue-unread')
        if (!stale && request === generation) setSummary({ adminId: adminId!, counts })
      } catch {
        // Keep the last counts if the background refresh fails.
      }
    }

    async function openQueue() {
      if (active) {
        try {
          await api<void>(`/admin/queue-unread/${active}/seen`, { method: 'PUT' })
        } catch {
          // Leave the badge visible if the server could not mark the queue as seen.
        }
      }
      if (!stale) await refresh()
    }

    void openQueue()
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 30000)
    window.addEventListener('focus', refresh)
    return () => {
      stale = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [active, adminId])

  return (path: string) => {
    const queue = path.split('/')[2] ?? ''
    return summary?.adminId === adminId && isQueue(queue) ? summary?.counts[queue] ?? 0 : 0
  }
}
