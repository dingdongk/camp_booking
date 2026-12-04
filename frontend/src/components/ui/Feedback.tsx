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
  toast: (text: string, durationMs?: number) => void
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
  const [notice, setNotice] = useState<{ text: string; durationMs?: number } | null>(null)
  const [modal, setModal] = useState<ConfirmOptions | null>(null)
  const [reason, setReason] = useState('')

  const toast = useCallback((text: string, durationMs?: number) => setNotice({ text, durationMs }), [])
  const notConnected = useCallback(() => toast('Not connected to the backend yet'), [toast])
  const confirm = useCallback((o: ConfirmOptions) => {
    setReason('')
    setModal(o)
  }, [])

  useEffect(() => {
    if (notice?.durationMs === undefined) return
    const timeout = window.setTimeout(() => setNotice((current) => current === notice ? null : current), notice.durationMs)
    return () => window.clearTimeout(timeout)
  }, [notice])

  // api() in src/api/client.ts fires this when a request cannot reach the backend at all.
  useEffect(() => {
    const onNetworkToast = (e: Event) => toast((e as CustomEvent<string>).detail)
    window.addEventListener('vc:toast', onNetworkToast)
    return () => window.removeEventListener('vc:toast', onNetworkToast)
  }, [toast])

  return (
    <FeedbackContext.Provider value={{ toast, notConnected, confirm }}>
      {children}
      {notice && (
        <div className="toast" role="status">
          <span className="bd2"></span>
          <span>{notice.text}</span>
          <button className="btn g s" style={{ color: '#9FB6AA', marginLeft: 'auto' }} onClick={() => setNotice(null)}>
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
