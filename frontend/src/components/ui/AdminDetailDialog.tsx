import { useEffect, useId, useRef, type ReactNode } from 'react'
import { PopupClose } from './PopupClose'

type Props = {
  label?: string
  title: string
  subtitle?: ReactNode
  busy?: boolean
  onClose: () => void
  children: ReactNode
}

export function AdminDetailDialog({ label, title, subtitle, busy, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => element?.close()
  }, [])

  function close() {
    if (busy) return
    dialog.current?.close()
    onClose()
  }

  return (
    <dialog ref={dialog} className="card admin-detail-dialog" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); close() }}>
      <header className="admin-detail-header">
        <div className="admin-detail-title">
          <div>
            {label && <p className="mut">{label}</p>}
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p className="mut">{subtitle}</p>}
          </div>
          <PopupClose label="Close details" disabled={busy} onClick={close} />
        </div>
      </header>
      {children}
    </dialog>
  )
}