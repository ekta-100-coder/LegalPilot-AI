import { useState, type FormEvent } from 'react'
import axios from 'axios'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import Icon from '../components/Icons'
import { Button, Notice, PageHeader } from '../components/ui'

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U'
}

export default function ProfilePage() {
  const { user, updateProfile, logout } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const navigate = useNavigate()

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextName = fullName.trim()
    if (!nextName) {
      setError('Enter your name before saving.')
      return
    }
    setError('')
    setMessage('')
    setSaving(true)
    try {
      await updateProfile(nextName)
      setFullName(nextName)
      setMessage('Your profile has been updated.')
    } catch (requestError) {
      if (axios.isAxiosError(requestError) && !requestError.response) {
        setError('Could not connect to your account. Check your connection and try again.')
      } else {
        setError('Your profile could not be updated. Please try again.')
      }
    } finally {
      setSaving(false)
    }
  }

  async function signOut() {
    setError('')
    setSigningOut(true)
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      navigate('/login', { replace: true, state: { notice: 'You have been signed out on this device. The server session could not be confirmed.' } })
    }
  }

  return (
    <div>
      <PageHeader eyebrow="Account" title="Profile & settings" description="Manage the account details associated with your LegalPilot workspace." />
      {message && <Notice kind="success">{message}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <div className="profile-layout">
        <section className="surface profile-card">
          <div className="profile-card-heading"><span className="avatar avatar-large">{initials(user?.full_name || '')}</span><div><h2>{user?.full_name}</h2><p>{user?.email}</p></div></div>
          <form className="profile-form" onSubmit={saveProfile}>
            <div className="section-heading compact"><div><h2>Personal information</h2><p>Update your name shown across the workspace.</p></div></div>
            <label className="field"><span>Full name</span><input value={fullName} maxLength={200} required onChange={(event) => setFullName(event.target.value)} /></label>
            <label className="field"><span>Email address</span><input type="email" value={user?.email || ''} readOnly aria-describedby="email-hint" /><small id="email-hint" className="field-hint">Email changes aren’t available in account settings.</small></label>
            <div className="profile-form-actions"><Button type="submit" disabled={saving || fullName.trim() === user?.full_name}>{saving ? 'Saving…' : 'Save changes'}</Button></div>
          </form>
        </section>
        <aside className="profile-aside">
          <section className="surface account-details">
            <div className="section-heading compact"><div><h2>Account details</h2><p>Your workspace identity</p></div></div>
            <dl className="account-details-list"><div><dt>Account type</dt><dd>{user?.role || 'Member'}</dd></div><div><dt>Email status</dt><dd>{user?.email_verified ? 'Verified' : 'Not verified'}</dd></div><div><dt>Account ID</dt><dd title={user?.id}>{user?.id ? `${user.id.slice(0, 8)}…` : '—'}</dd></div></dl>
          </section>
          <section className="surface security-card">
            <span className="security-icon"><Icon name="shield" /></span>
            <h2>Account security</h2>
            <p>Your password is securely protected. Password changes and multi-factor settings aren’t available in this version.</p>
            <span className="security-state"><span />Secure sign-in enabled</span>
          </section>
          <section className="surface signout-card">
            <div><h2>Sign out</h2><p>End your LegalPilot session on this device.</p></div>
            <Button variant="secondary" onClick={() => void signOut()} disabled={signingOut}><Icon name="logout" size={16} />{signingOut ? 'Signing out…' : 'Sign out'}</Button>
          </section>
          <Link className="back-link" to="/dashboard"><Icon name="chevron" size={15} />Back to overview</Link>
        </aside>
      </div>
    </div>
  )
}
