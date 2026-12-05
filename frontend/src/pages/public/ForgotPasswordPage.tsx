import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { forgotPassword } from '../../auth/session'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage('')
    setError('')

    if (!email.trim()) {
      setError('Please enter your email address.')
      return
    }

    setLoading(true)

    try {
      await forgotPassword(email.trim())
      setMessage('If an account exists for that email, a password reset link will be sent.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send the reset link. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 520 }}>
      <div className="card pad24" style={{ marginTop: 18 }}>
        <button className="bk" onClick={() => navigate('/login')}>
          ← Back to login
        </button>

        <h1 style={{ fontSize: 27, marginTop: 8 }}>Reset your password</h1>
        <p className="lead" style={{ marginTop: 8 }}>
          Enter the email on your account and we will send a reset link.
        </p>

        <form onSubmit={handleSubmit}>
          <div className="col" style={{ gap: 14, marginTop: 20 }}>
            <div className="fld">
              <span className="lbl">Email address *</span>
              <input
                className="inp"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            {message && <p role="status">{message}</p>}
            {error && <p role="alert">{error}</p>}

            <button className="btn p w" type="submit" disabled={loading}>
              {loading ? 'Sending...' : 'Send reset link'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
