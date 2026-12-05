import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { resetPassword } from '../../auth/session'

function getRecoveryToken() {
  const params = new URLSearchParams(window.location.hash.substring(1))
  return params.get('access_token') ?? ''
}

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [token] = useState(getRecoveryToken)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage('')
    setError('')

    if (!token) {
      setError('Your reset link is invalid or expired. Please request a new one.')
      return
    }

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    setLoading(true)

    try {
      await resetPassword(token, password)
      setMessage('Your password has been successfully updated. You can now log in.')
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset your password. Please try again.')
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

        <h1 style={{ fontSize: 27, marginTop: 8 }}>Choose a new password</h1>

        <p className="lead" style={{ marginTop: 8 }}>
          Enter your new password below.
        </p>
        
        {!token && (
            <p role="alert" style={{ marginTop: 16 }}>
                Your password reset link is invalid or expired.
                Please request a new reset link.
            </p>
        )}

        <form onSubmit={handleSubmit}>
          <div className="col" style={{ gap: 14, marginTop: 20 }}>
            <div className="fld">
              <span className="lbl">New password *</span>
              <input
                className="inp"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                disabled={loading || !token || !!message}
              />
            </div>

            <div className="fld">
              <span className="lbl">Confirm new password *</span>
              <input
                className="inp"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                disabled={loading || !token || !!message}
              />
            </div>

            {message && <p role="status">{message}</p>}
            {error && <p role="alert">{error}</p>}

            {!message && (
              <button
                className="btn p w"
                type="submit"
                disabled={loading || !token}
              >
                {loading ? 'Updating...' : 'Update password'}
              </button>
            )}

            {message && (
              <button
                className="btn p w"
                type="button"
                onClick={() => navigate('/login')}
              >
                Go to login
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
