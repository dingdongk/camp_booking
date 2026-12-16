import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { forgotPassword } from '../../auth/session'
import { useFeedback } from '../../components/ui/Feedback'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit() {
    setError(null)

    if (!email.trim()) {
      setError('Please enter your email address.')
      return
    }

    setBusy(true)
    try {
      await forgotPassword(email.trim())
      toast('If an account exists for this email, a password reset link has been sent.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reset link.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 520 }}>
      <div className="card pad24" style={{ marginTop: 18 }}>
        <button className="bk" onClick={() => navigate('/login')}>← Back to login</button>
        <h1 style={{ fontSize: 27, marginTop: 8 }}>Reset your password</h1>
        <p className="lead" style={{ marginTop: 8 }}>Enter the email on your account and we will send a reset link.</p>
        <div className="col" style={{ gap: 14, marginTop: 20 }}>
          <div className="fld"><span className="lbl">Email address *</span>
            <input className="inp" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <div className="row" style={{ gap: 9 }}><span className="bg er">{error}</span></div>}
          <button className="btn p w" disabled={busy} onClick={() => void handleSubmit()}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </div>
      </div>
    </div>
  )
}
