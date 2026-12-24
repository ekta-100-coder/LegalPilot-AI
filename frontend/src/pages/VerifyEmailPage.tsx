import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import AuthFrame from '../components/AuthFrame'
import { Button, Notice } from '../components/ui'
import { api } from '../api'

type VerificationState = { email?: string; notice?: string }

export default function VerifyEmailPage() {
  const { capabilities, isLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const state = location.state as VerificationState | null
  const token = searchParams.get('token') || ''
  const [email, setEmail] = useState(state?.email || '')
  const [message, setMessage] = useState(state?.notice || '')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const verificationStarted = useRef(false)

  useEffect(() => {
    if (isLoading || !capabilities.email_verification_enabled || !token || verificationStarted.current) return
    verificationStarted.current = true
    let active = true
    api.post('/auth/email-verification/confirm', { token })
      .then(() => { if (active) setMessage('Your email has been verified. You can now sign in.') })
      .catch(() => { if (active) setError('This verification link is invalid or expired. Request a new verification email.') })
    return () => { active = false }
  }, [capabilities.email_verification_enabled, isLoading, token])

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSubmitting(true)
    try {
      await api.post('/auth/email-verification/request', { email: email.trim() })
      setMessage('If email verification is needed, a new link has been sent.')
    } catch {
      setError('A verification email could not be sent. Please try again later.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame footer={<>Back to <Link to="/login">sign in</Link></>}>
      <div className="auth-form">
        <div className="auth-heading"><span className="eyebrow">EMAIL VERIFICATION</span><h1>Verify your email</h1><p>Confirm your email address to secure access to your LegalPilot account.</p></div>
        {isLoading ? <Notice kind="info">Checking email verification options…</Notice> : !capabilities.email_verification_enabled ? (
          <Notice kind="info">Email verification isn’t configured for this workspace. Email/password accounts can continue to sign in.</Notice>
        ) : (
          <>
            {message && <Notice kind="success">{message}{message.includes('verified') && <> <Link to="/login">Sign in</Link>.</>}</Notice>}
            {error && <Notice kind="error">{error}</Notice>}
            {!token && (
              <form className="auth-form" onSubmit={resend}>
                <label className="field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@organization.com" /></label>
                <Button type="submit" className="auth-submit" disabled={submitting}>{submitting ? 'Sending…' : 'Resend verification email'}</Button>
              </form>
            )}
          </>
        )}
      </div>
    </AuthFrame>
  )
}
