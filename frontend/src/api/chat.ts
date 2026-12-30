import type { CampsiteSummary } from '../types/models'
import { api } from './client'

export interface ChatMessage {
  who: 'bot' | 'usr'
  text: string
  campsites?: (CampsiteSummary & { highlight?: string })[]
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface SendChatMessageResult {
  reply: string
  sessionId?: string
  campsite_ids: string[]
  campsite_highlights: Record<string, string>
}

export async function sendChatMessage(input: {
  message: string
  isCamper: boolean
  sessionId?: string
  history?: ChatTurn[]
}): Promise<SendChatMessageResult> {
  if (input.isCamper) {
    return api<SendChatMessageResult>('/chat', {
      method: 'POST',
      body: JSON.stringify({ sessionId: input.sessionId, message: input.message }),
    })
  }
  return api<SendChatMessageResult>('/chat/guest', {
    method: 'POST',
    body: JSON.stringify({ message: input.message, history: input.history ?? [] }),
  })
}

export const CHAT_SUGGESTIONS = [
  'Find campsites near Da Lat.',
  'I want a campsite near a lake.',
  'Find a campsite suitable for 10 people.',
  'Show me campsites with BBQ facilities.',
  'Find campsites with mountain views.',
  'Find a campsite suitable for families.',
]

export const CHAT_INTRO: ChatMessage = {
  who: 'bot',
  text: 'Chao ban! I am the VietCamp assistant.\nTell me where you want to camp, how many people, your budget per night and what facilities you need. I only recommend campsites that exist in the VietCamp directory.',
}

export async function getChatIntro(): Promise<ChatMessage[]> {
  return [CHAT_INTRO]
}
