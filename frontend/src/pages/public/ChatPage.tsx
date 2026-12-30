import { useState } from 'react'
import { CHAT_SUGGESTIONS } from '../../api/chat'
import { CampsiteCard } from '../../components/campsite/CampsiteCard'
import { useChatSession } from '../../components/chat/useChatSession'
import { useFeedback } from '../../components/ui/Feedback'

export default function ChatPage() {
  const { messages, send, sending, error, reset } = useChatSession()
  const { notConnected } = useFeedback()
  const [draft, setDraft] = useState('')

  function submit() {
    const text = draft
    setDraft('')
    void send(text)
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div>
          <h1 style={{ fontSize: 27 }}>AI campsite assistant</h1>
          <p className="mut" style={{ marginTop: 6 }}>Describe your trip. The assistant turns it into filters and only returns campsites from the VietCamp directory.</p>
        </div>
        <button className="btn s mla" style={{ marginLeft: 'auto' }} onClick={reset}>New conversation</button>
      </div>
      {error && <p className="mut" style={{ color: '#d9534f' }}>{error}</p>}
      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 520px' }}>
          <div className="card chat">
            <div className="msgs">
              {messages.map((m, i) => (
                <div key={i}>
                  <div className={m.who === 'bot' ? 'msg bot' : 'msg usr'} style={{ whiteSpace: 'pre-line' }}>{m.text}</div>
                  {m.campsites && m.campsites.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 10 }}>
                      {m.campsites.map((s) => (
                        <div key={s.id} style={{ maxWidth: 340 }}>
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
              <div style={{ padding: '0 18px 14px' }}>
                <p className="mut" style={{ marginBottom: 8 }}>Try asking:</p>
                <div className="sugg">
                  {CHAT_SUGGESTIONS.slice(0, 4).map((s) => <button key={s} onClick={() => send(s)} disabled={sending}>{s}</button>)}
                </div>
              </div>
            )}
            <div className="cin">
              <input
                className="inp"
                type="text"
                placeholder="e.g. quiet campsite near Da Lat for 4 people under 800,000 ₫"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) submit() }}
              />
              <button className="btn p" onClick={submit} disabled={sending || !draft.trim()}>Send</button>
            </div>
          </div>
        </div>
        <aside style={{ flex: '0 0 360px' }}>
          <div className="card pad">
            <h3>Interpreted preferences</h3>
            <p className="mut" style={{ marginTop: 4 }}>What the assistant understood, as search filters.</p>
            <p className="mut" style={{ marginTop: 12 }}>Nothing yet — send a message to see the filters.</p>
            <div className="hr"></div>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn s" disabled>Open in search</button>
              <button className="btn s" onClick={notConnected}>Adjust preferences</button>
            </div>
          </div>
          <div className="card pad" style={{ marginTop: 18 }}>
            <h3>Matching campsites</h3>
          </div>
        </aside>
      </div>
    </div>
  )
}
