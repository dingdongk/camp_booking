import { useId, useState } from 'react'

export function PasswordField({ label, value, onChange, autoComplete, hint }: {
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  hint?: string
}) {
  const id = useId()
  const [shown, setShown] = useState(false)

  return (
    <div className="fld">
      <label className="lbl" htmlFor={id}>{label} *</label>
      <div className="row" style={{ gap: 8 }}>
        <input
          id={id}
          className="inp"
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          spellCheck={false}
          autoCapitalize="none"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
          style={{ flex: 1, minWidth: 0 }}
        />
        <button
          type="button"
          className="btn s"
          aria-controls={id}
          aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          onClick={() => setShown(!shown)}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && <span id={`${id}-hint`} className="mut">{hint}</span>}
    </div>
  )
}
