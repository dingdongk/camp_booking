import { useState } from 'react'
import { ApiError } from '../../api/client'
import { CHAT_INTRO, sendChatMessage, type ChatMessage, type ChatTurn } from '../../api/chat'
import { getCampsiteDetail } from '../../api/campsites'
import type { CampsiteSummary } from '../../types/models'
import { useSession } from '../../auth/session'

async function fetchCampsites(ids: string[]): Promise<CampsiteSummary[]> {
  const month = new Date().toISOString().slice(0, 7)
  const results = await Promise.allSettled(ids.map((id) => getCampsiteDetail(id, month)))
  return results
    .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof getCampsiteDetail>>> => r.status === 'fulfilled')
    .map((r) => r.value.site)
}

export function useChatSession() {
  const user = useSession()
  const [messages, setMessages] = useState<ChatMessage[]>([CHAT_INTRO])
  const [history, setHistory] = useState<ChatTurn[]>([])
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || sending) return

    setMessages((prev) => [...prev, { who: 'usr', text: trimmed }])
    setError(null)
    setSending(true)
    try {
      const result = await sendChatMessage({
        message: trimmed,
        isCamper: !!user,
        sessionId,
        history,
      })
      const campsites = result.campsite_ids.length > 0
        ? (await fetchCampsites(result.campsite_ids)).map((s) => ({ ...s, highlight: result.campsite_highlights[s.id] }))
        : undefined
      setMessages((prev) => [...prev, { who: 'bot', text: result.reply, campsites }])
      setHistory((prev) => [...prev, { role: 'user', content: trimmed }, { role: 'assistant', content: result.reply }])
      if (result.sessionId) setSessionId(result.sessionId)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the AI assistant.')
    } finally {
      setSending(false)
    }
  }

  function reset() {
    setMessages([CHAT_INTRO])
    setHistory([])
    setSessionId(undefined)
    setError(null)
  }

  return { messages, send, sending, error, reset }
}
