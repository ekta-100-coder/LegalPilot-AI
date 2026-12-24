import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { useAuth } from '../auth'
import AuthFrame from '../components/AuthFrame'
import Icon from '../components/Icons'
import { Button, Notice } from '../components/ui'

export default function RegisterPage() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { register, user, isLoading, capabilities } = useAuth()
  const navigate = useNavigate()

  if (user) return <Navigate to="/dashboard" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Your passwords don’t match. Please check and try again.')
      return
    }
    setSubmitting(true)
    try {
      await register(fullName.trim(), email.trim(), password)
      if (capabilities?.email_verification_enabled) {
        navigate('/verify-email', { state: { email: email.trim(), notice: 'Account created. Check your inbox to verify your email.' } })
      } else {
        navigate('/login', { state: { notice: 'Account created. Sign in with your new credentials.' } })
      }
    } catch (requestError) {
      if (axios.isAxiosError(requestError)) {
        const status = requestError.response?.status
        if (status === 409) {
          setError('An account with this email already exists. Sign in or use a different email.')
        } else if (status === 422) {
          setError('Check your name, email, and password. Passwords must be at least 8 characters.')
        } else if (!requestError.response) {
          setError('We couldn’t connect to LegalPilot. Check your connection and try again.')
        } else if (status && status >= 500) {
          setError('Registration is temporarily unavailable. Please try again later.')
        } else {
          setError('We couldn’t create your account. Check your details and try again.')
        }
      } else {
        setError('We couldn’t create your account. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame footer={<>Already have an account? <Link to="/login">Sign in</Link></>}>
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-heading"><span className="eyebrow">GET STARTED</span><h1>Create your account</h1><p>Set up your private LegalPilot workspace.</p></div>
        {error && <Notice kind="error">{error}</Notice>}
        <label className="field"><span>Full name</span><input autoComplete="name" required maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your full name" /></label>
        <label className="field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@organization.com" /></label>
        <label className="field"><span>Password</span><span className="password-wrap"><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={17} /></button></span><small className="field-hint">Use at least 8 characters.</small></label>
        <label className="field"><span>Confirm password</span><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Re-enter your password" /></label>
        <Button type="submit" className="auth-submit" disabled={submitting || Boolean(isLoading)}>{submitting ? 'Creating account…' : 'Create account'}{!submitting && <Icon name="chevron" size={16} />}</Button>
      </form>
    </AuthFrame>
  )
}
