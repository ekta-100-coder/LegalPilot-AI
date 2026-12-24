import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import AuthFrame from '../components/AuthFrame'
import { Button, Notice } from '../components/ui'
import { api } from '../api'

export default function ForgotPasswordPage() {
  const { capabilities, isLoading } = useAuth()
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setError('')
    setSubmitting(true)
    try {
      await api.post('/auth/password-reset/request', { email: email.trim() })
      setMessage('If an active account exists for this email, password reset instructions have been sent.')
    } catch {
      setError('Password reset could not be completed. Please try again later.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame footer={<>Remembered your password? <Link to="/login">Sign in</Link></>}>
      <div className="auth-form">
        <div className="auth-heading"><span className="eyebrow">ACCOUNT RECOVERY</span><h1>Reset your password</h1><p>We’ll send a secure reset link if email recovery is enabled for your workspace.</p></div>
        {isLoading ? <Notice kind="info">Checking available account recovery options…</Notice> : !capabilities.password_reset_enabled ? (
          <Notice kind="info">Password reset email isn’t configured yet. Ask your workspace administrator to configure email delivery, or contact them to regain access.</Notice>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            {message && <Notice kind="success">{message}</Notice>}
            {error && <Notice kind="error">{error}</Notice>}
            <label className="field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@organization.com" /></label>
            <Button type="submit" className="auth-submit" disabled={submitting}>{submitting ? 'Sending…' : 'Send reset link'}</Button>
          </form>
        )}
      </div>
    </AuthFrame>
  )
}
