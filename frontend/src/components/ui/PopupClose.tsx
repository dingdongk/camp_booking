export function PopupClose({ label, disabled, onClick }: {
  label: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className="popup-close" aria-label={label} disabled={disabled} onClick={onClick}>
      <span aria-hidden="true">×</span>
    </button>
  )
}
