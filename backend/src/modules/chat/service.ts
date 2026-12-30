import { randomUUID } from 'node:crypto'
import { env } from '../../config/env.js'
import { asUser } from '../../db/tx.js'
import { httpError } from '../../utils/errors.js'

type ChatTurn = { role: string; content: string }
type AiResult = { reply: string; filters: Record<string, unknown>; campsite_ids: string[]; campsite_highlights: Record<string, string> }

export async function getOrCreateSession(userId: string, sessionId?: string): Promise<string> {
  return asUser(userId, async (client) => {
    if (sessionId) {
      const { rows } = await client.query('select id from chat_sessions where id = $1', [sessionId])
      if (rows.length === 0) throw httpError(404, 'session_not_found', 'Session not found.')
      return sessionId
    }
    const { rows } = await client.query('insert into chat_sessions (user_id) values ($1) returning id', [userId])
    return rows[0].id as string
  })
}

export async function callAi(history: ChatTurn[], message: string): Promise<AiResult> {
  if (!env.AI_SERVICE_URL || !env.AI_SERVICE_TOKEN) {
    throw httpError(503, 'ai_service_not_configured', 'AI_SERVICE_URL/AI_SERVICE_TOKEN are not configured.')
  }
  let response: Response
  try {
    response = await fetch(`${env.AI_SERVICE_URL.replace(/\/$/, '')}/internal/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.AI_SERVICE_TOKEN}`, 'Content-Type': 'application/json', 'X-Request-ID': randomUUID() },
      body: JSON.stringify({ user_id: 'chat', session_id: randomUUID(), history, message }),
      signal: AbortSignal.timeout(35000),
    })
  } catch {
    throw httpError(503, 'ai_unavailable', 'The AI service could not be reached.')
  }
  const data = await response.json()
  if (!response.ok) throw httpError(response.status, 'ai_error', JSON.stringify(data))
  return data
}

export async function callAiAndPersist(userId: string, sessionId: string, message: string): Promise<AiResult> {
  return asUser(userId, async (client) => {
    await client.query('select 1 from chat_sessions where id = $1 for update', [sessionId])
    const { rows } = await client.query(
      'select role, content from chat_messages where session_id = $1 order by id desc limit $2',
      [sessionId, env.CHAT_HISTORY_MAX_MESSAGES],
    )
    const history = rows.reverse() as ChatTurn[]

    const result = await callAi(history, message)

    await client.query(
      `insert into chat_messages (session_id, user_id, role, content, campsite_ids) values
       ($1, $2, 'user', $3, null),
       ($1, $2, 'assistant', $4, $5)`,
      [sessionId, userId, message, result.reply, result.campsite_ids],
    )
    await client.query('update chat_sessions set updated_at = now() where id = $1', [sessionId])
    return result
  })
}
