import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { env } from '../../config/env.js'
import { httpError } from '../../utils/errors.js'

export const chatRouter = Router()

chatRouter.post('/', async (req, res) => {
  if (!env.AI_SERVICE_URL || !env.AI_SERVICE_TOKEN) {
    throw httpError(503, 'ai_service_not_configured', 'AI_SERVICE_URL/AI_SERVICE_TOKEN are not configured.')
  }
  let response: Response
  try {
    response = await fetch(`${env.AI_SERVICE_URL.replace(/\/$/, '')}/internal/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.AI_SERVICE_TOKEN}`, 'Content-Type': 'application/json', 'X-Request-ID': randomUUID() },
      body: JSON.stringify({
        user_id: 'swagger-test', session_id: randomUUID(),
        history: req.body?.history ?? [], message: req.body?.message,
      }),
      signal: AbortSignal.timeout(35000),
    })
  } catch {
    throw httpError(503, 'ai_unavailable', 'The AI service could not be reached.')
  }
  const data = await response.json()
  if (!response.ok) throw httpError(response.status, 'ai_error', JSON.stringify(data))
  res.json(data)
})
