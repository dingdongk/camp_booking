import { Router } from 'express'
import { env } from '../../config/env.js'
import { auth } from '../../middleware/auth.js'
import { validate } from '../../middleware/validate.js'
import { log } from '../../utils/logger.js'
import { camperChatBody, guestChatBody } from './schemas.js'
import { callAi, callAiAndPersist, getOrCreateSession } from './service.js'

export const chatRouter = Router()

chatRouter.post('/', auth, validate({ body: camperChatBody }), async (req, res) => {
  const userId = req.user!.id
  log('info', 'chat.message_received', { requestId: req.requestId, message: req.body.message })
  const sessionId = await getOrCreateSession(userId, req.body.sessionId)
  const result = await callAiAndPersist(userId, sessionId, req.body.message)
  log('info', 'chat.reply_received', { requestId: req.requestId, reply: result.reply })
  const { reply, filters, campsite_ids, campsite_highlights, ...debug } = result
  res.json({ reply, filters, campsite_ids, campsite_highlights, sessionId, ...debug })
})

export const guestChatRouter = Router()

guestChatRouter.post('/guest', validate({ body: guestChatBody }), async (req, res) => {
  log('info', 'chat.message_received', { requestId: req.requestId, message: req.body.message })
  const history = req.body.history.slice(-env.CHAT_HISTORY_MAX_MESSAGES)
  const result = await callAi(history, req.body.message)
  log('info', 'chat.reply_received', { requestId: req.requestId, reply: result.reply })
  res.json(result)
})
