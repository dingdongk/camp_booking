import { useEffect, useId, useRef, type ReactNode } from 'react'

const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 6

export function AdminRowActions({ name, children }: { name: string; children: ReactNode }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const popover = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const button = trigger.current
    const panel = popover.current
    if (!button || !panel) return

    const table = button.closest('.admin-directory-table-scroll')

    function position() {
      if (!panel || !button || !panel.matches(':popover-open')) return

      const { clientWidth, clientHeight } = document.documentElement
      const anchor = button.getBoundingClientRect()
      const tableBounds = table?.getBoundingClientRect()
      const visibleLeft = Math.max(0, tableBounds?.left ?? 0)
      const visibleRight = Math.min(clientWidth, tableBounds?.right ?? clientWidth)
      const visibleTop = Math.max(0, tableBounds?.top ?? 0)
      const visibleBottom = Math.min(clientHeight, tableBounds?.bottom ?? clientHeight)
      if (anchor.right <= visibleLeft || anchor.left >= visibleRight ||
          anchor.bottom <= visibleTop || anchor.top >= visibleBottom) {
        panel.hidePopover()
        return
      }

      const { width, height } = panel.getBoundingClientRect()
      const below = anchor.bottom + TRIGGER_GAP
      const above = anchor.top - TRIGGER_GAP - height
      const preferredTop = below + height <= clientHeight - VIEWPORT_MARGIN ? below : above
      const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.right - width, clientWidth - width - VIEWPORT_MARGIN))
      const top = Math.max(VIEWPORT_MARGIN, Math.min(preferredTop, clientHeight - height - VIEWPORT_MARGIN))
      panel.style.left = `${left}px`
      panel.style.top = `${top}px`
    }

    const resize = new ResizeObserver(position)
    function stopTracking() {
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      resize.disconnect()
    }

    function syncTracking() {
      if (!panel?.matches(':popover-open')) {
        stopTracking()
        return
      }

      position()
      if (!panel.matches(':popover-open')) return
      window.addEventListener('scroll', position, { capture: true, passive: true })
      window.addEventListener('resize', position)
      resize.observe(panel)
      if (table) resize.observe(table)
    }

    panel.addEventListener('toggle', syncTracking)
    return () => {
      panel.removeEventListener('toggle', syncTracking)
      stopTracking()
    }
  }, [])

  return (
    <>
      <button ref={trigger} type="button" className="btn s admin-row-menu"
        aria-label={`More actions for ${name}`} popoverTarget={id}>
        <span aria-hidden="true">⋯</span>
      </button>
      <div id={id} ref={popover} popover="auto" className="admin-row-menu-panel" onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) popover.current?.hidePopover()
      }}>
        {children}
      </div>
    </>
  )
}
