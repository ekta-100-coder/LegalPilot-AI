import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { useAuth } from '../auth'
import AuthFrame from '../components/AuthFrame'
import Icon from '../components/Icons'
import GoogleSignInButton from '../components/GoogleSignInButton'
import { Button, Notice } from '../components/ui'

type LoginLocationState = { notice?: string; from?: { pathname?: string } }

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [needsVerification, setNeedsVerification] = useState(false)
  const { login, loginWithGoogle, user, isLoading, capabilities } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as LoginLocationState | null

  if (user) return <Navigate to="/dashboard" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNeedsVerification(false)
    setSubmitting(true)
    try {
      await login(email.trim(), password)
      navigate(state?.from?.pathname || '/dashboard', { replace: true })
    } catch (requestError) {
      if (axios.isAxiosError(requestError) && !requestError.response) {
        setError('We couldn’t connect to LegalPilot. Check your connection and try again.')
      } else if (axios.isAxiosError(requestError) && requestError.response?.status === 403 && requestError.response.data?.detail === 'Email verification required') {
        setError('Verify your email address before signing in.')
        setNeedsVerification(true)
      } else {
        setError('We couldn’t sign you in with those details. Check your email and password.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function signInWithGoogle(credential: string) {
    setError('')
    setSubmitting(true)
    try {
      await loginWithGoogle(credential)
      navigate(state?.from?.pathname || '/dashboard', { replace: true })
    } catch {
      setError('Google sign-in couldn’t be completed. Try again or use your email and password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame footer={<>New to LegalPilot? <Link to="/register">Create an account</Link></>}>
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-heading"><span className="eyebrow">WELCOME BACK</span><h1>Sign in to your workspace</h1><p>Enter your account details to continue.</p></div>
        {state?.notice && <Notice kind="success">{state.notice}</Notice>}
        {error && <Notice kind="error">{error}</Notice>}
        {needsVerification && <Link className="auth-action-link" to="/verify-email" state={{ email }}>Resend verification email</Link>}
        <GoogleSignInButton clientId={capabilities?.google_client_id || null} isChecking={Boolean(isLoading)} onCredential={(credential) => void signInWithGoogle(credential)} />
        <div className="auth-divider"><span>or sign in with email</span></div>
        <label className="field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@organization.com" /></label>
        <label className="field"><span>Password</span><span className="password-wrap"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={17} /></button></span></label>
        <Link className="forgot-link" to="/forgot-password">Forgot password?</Link>
        <Button type="submit" className="auth-submit" disabled={submitting || Boolean(isLoading)}>{submitting ? 'Signing in…' : 'Sign in'}{!submitting && <Icon name="chevron" size={16} />}</Button>
        <div className="auth-security"><Icon name="shield" size={15} />Your workspace is protected by secure authentication.</div>
      </form>
    </AuthFrame>
  )
}
