import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

interface ConfirmOptions {
  title: string
  body: string
  ok: string
  danger?: boolean
  /** When set, the dialog also collects a required reason text before the confirm button can be pressed. */
  reasonLabel?: string
  onConfirm?: (reason?: string) => void
}

interface Feedback {
  toast: (text: string) => void
  /** Actions that need the backend show this until the REST API is wired in. */
  notConnected: () => void
  confirm: (opts: ConfirmOptions) => void
}

const FeedbackContext = createContext<Feedback | null>(null)

export function useFeedback(): Feedback {
  const ctx = useContext(FeedbackContext)
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider')
  return ctx
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState<string | null>(null)
  const [modal, setModal] = useState<ConfirmOptions | null>(null)
  const [reason, setReason] = useState('')

  const toast = useCallback((t: string) => setText(t), [])
  const notConnected = useCallback(() => setText('Not connected to the backend yet'), [])
  const confirm = useCallback((o: ConfirmOptions) => {
    setReason('')
    setModal(o)
  }, [])

  // api() in src/api/client.ts fires this when a request cannot reach the backend at all.
  useEffect(() => {
    const onNetworkToast = (e: Event) => setText((e as CustomEvent<string>).detail)
    window.addEventListener('vc:toast', onNetworkToast)
    return () => window.removeEventListener('vc:toast', onNetworkToast)
  }, [])

  return (
    <FeedbackContext.Provider value={{ toast, notConnected, confirm }}>
      {children}
      {text && (
        <div className="toast">
          <span className="bd2"></span>
          <span>{text}</span>
          <button className="btn g s" style={{ color: '#9FB6AA', marginLeft: 'auto' }} onClick={() => setText(null)}>
            Dismiss
          </button>
        </div>
      )}
      {modal && (
        <div className="ovl">
          <div className="mod">
            <h3>{modal.title}</h3>
            <p className="lead" style={{ marginTop: 10 }}>{modal.body}</p>
            {modal.reasonLabel && (
              <div className="fld" style={{ marginTop: 14 }}>
                <span className="lbl">{modal.reasonLabel}</span>
                <textarea className="inp" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
            )}
            <div className="row" style={{ marginTop: 20, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button
                className={modal.danger ? 'btn d' : 'btn p'}
                disabled={!!modal.reasonLabel && !reason.trim()}
                onClick={() => {
                  setModal(null)
                  if (modal.onConfirm) modal.onConfirm(modal.reasonLabel ? reason : undefined)
                  else notConnected()
                }}
              >
                {modal.ok}
              </button>
            </div>
          </div>
        </div>
      )}
    </FeedbackContext.Provider>
  )
}
