import { PopupClose } from '../ui/PopupClose'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CHAT_SUGGESTIONS } from '../../api/chat'
import { CampsiteCard } from '../campsite/CampsiteCard'
import { useFeedback } from '../ui/Feedback'
import { useChatSession } from './useChatSession'

const HIDDEN_ON = ['/chat', '/login', '/register', '/forgot-password']
const OPEN_EVENT = 'vietcamp:open-chat'

export function openChatWidget() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function ChatWidget() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const { messages, send, sending, error } = useChatSession()
  const [open, setOpen] = useState(false)
  const [big, setBig] = useState(false)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const show = () => setOpen(true)
    window.addEventListener(OPEN_EVENT, show)
    return () => window.removeEventListener(OPEN_EVENT, show)
  }, [])

  useEffect(() => {
    if (error) toast(error)
  }, [error, toast])

  function submit() {
    const text = draft
    setDraft('')
    void send(text)
  }

  if (HIDDEN_ON.includes(pathname)) return null

  if (!open) {
    return (
      <button className="fab" onClick={() => setOpen(true)} aria-label="Open the AI campsite assistant">
        <span className="ping"></span>
        <svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2.8l1.8 4.1 4.4.5-3.3 3 .9 4.4-3.8-2.2-3.8 2.2.9-4.4-3.3-3 4.4-.5z"></path>
          <path d="M5 19.4h14" strokeLinecap="round"></path>
          <path d="M8.2 16.6l1.3-1.6M15.8 16.6l-1.3-1.6" strokeLinecap="round"></path>
        </svg>
      </button>
    )
  }

  return (
    <div className={big ? 'mini big' : 'mini'}>
      <div className="mh">
        <span className="aiav">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#9CCFB4" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l1.8 4.1 4.4.5-3.3 3 .9 4.4L12 12.8 8.2 15l.9-4.4-3.3-3 4.4-.5z"></path>
          </svg>
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="ttl">VietCamp AI assistant</span><br />
          <span className="sub2">Ask in Vietnamese or English</span>
        </span>
        <button onClick={() => setBig(!big)} aria-label="Expand or shrink the chat">{big ? '⤢' : '⤡'}</button>
        <button onClick={() => setOpen(false)} aria-label="Minimize the chat">−</button>
        <PopupClose label="Close the chat" onClick={() => { setOpen(false); setBig(false) }} />
      </div>
      <div className="body2">
        <div className="msgs">
          {messages.map((m, i) => (
            <div key={i}>
              <div className={m.who === 'bot' ? 'msg bot' : 'msg usr'} style={{ whiteSpace: 'pre-line' }}>{m.text}</div>
              {m.campsites && m.campsites.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 8 }}>
                  {m.campsites.map((s) => (
                    <div key={s.id}>
                      {s.highlight && <p className="msg bot" style={{ marginBottom: 6 }}>{s.highlight}</p>}
                      <CampsiteCard site={s} variant="compact" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {sending && <div className="typ"><i></i><i></i><i></i></div>}
        </div>
        {messages.length <= 1 && (
          <div style={{ padding: '0 14px 10px' }}>
            <p className="mut" style={{ marginBottom: 7 }}>Try asking:</p>
            <div className="sugg">
              {CHAT_SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} disabled={sending}>{s}</button>)}
            </div>
          </div>
        )}
        <div className="row" style={{ gap: 8, padding: '0 14px 10px' }}>
          <button className="btn s" onClick={() => { setOpen(false); navigate('/chat') }}>Full assistant page</button>
        </div>
        <div className="cin">
          <input
            className="inp"
            type="text"
            placeholder="Ask about campsites, regions, budget, facilities"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) submit() }}
          />
          <button className="btn p" onClick={submit} disabled={sending || !draft.trim()} aria-label="Send">Send</button>
        </div>
      </div>
    </div>
  )
}
