import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth'
import AuthFrame from '../components/AuthFrame'
import { Button, Notice } from '../components/ui'
import { api } from '../api'

export default function ResetPasswordPage() {
  const { capabilities, isLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setError('')
    if (password !== confirmation) {
      setError('Your passwords don’t match. Please check and try again.')
      return
    }
    setSubmitting(true)
    try {
      await api.post('/auth/password-reset/confirm', { token, password })
      setMessage('Your password has been updated. Sign in with your new password.')
    } catch {
      setError('This reset link is invalid or expired. Request a new link and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame footer={<>Back to <Link to="/login">sign in</Link></>}>
      <div className="auth-form">
        <div className="auth-heading"><span className="eyebrow">ACCOUNT RECOVERY</span><h1>Choose a new password</h1><p>Create a new password for your LegalPilot account.</p></div>
        {isLoading ? <Notice kind="info">Checking account recovery options…</Notice> : !capabilities.password_reset_enabled ? (
          <Notice kind="info">Password reset isn’t configured for this workspace. Contact your workspace administrator for help.</Notice>
        ) : !token ? (
          <Notice kind="error">This reset link is missing or invalid. <Link to="/forgot-password">Request a new link</Link>.</Notice>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            {message && <Notice kind="success">{message} <Link to="/login">Sign in</Link>.</Notice>}
            {error && <Notice kind="error">{error}</Notice>}
            <label className="field"><span>New password</span><input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label className="field"><span>Confirm new password</span><input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
            <Button type="submit" className="auth-submit" disabled={submitting || Boolean(message)}>{submitting ? 'Updating…' : 'Update password'}</Button>
          </form>
        )}
      </div>
    </AuthFrame>
  )
}
