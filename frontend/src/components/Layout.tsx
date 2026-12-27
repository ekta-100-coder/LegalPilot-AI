import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import Icon, { type IconName } from './Icons'

const primaryLinks: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/dashboard', label: 'Overview', icon: 'overview', end: true },
  { to: '/documents', label: 'Documents', icon: 'file' },
  { to: '/research-workspace', label: 'Research Workspace', icon: 'search' },
  { to: '/activity', label: 'Activity', icon: 'history' },
]

const researchLinks: { to: string; label: string; icon: IconName }[] = [
  { to: '/saved-research', label: 'Saved Research', icon: 'bookmark' },
  { to: '/research-history', label: 'Research History', icon: 'history' },
]

const intelligenceLinks: { to: string; label: string; icon: IconName; available?: boolean }[] = [
  { to: '/judicial-intelligence', label: 'Judicial Intelligence', icon: 'scales' },
  { to: '/judgment-understanding', label: 'Judgment Understanding', icon: 'file', available: true },
  { to: '/legal-evidence', label: 'Legal Evidence', icon: 'sparkles', available: true },
  { to: '/case-comparison', label: 'Case Comparison', icon: 'file', available: true },
]

const preparationLinks: { to: string; label: string; icon: IconName }[] = [
  { to: '/scenario-analysis', label: 'Case Scenario Analysis', icon: 'chart' },
  { to: '/mock-hearing', label: 'Mock Hearing', icon: 'scales' },
  { to: '/advocacy-assistant', label: 'Persuasive Advocacy', icon: 'sparkles' },
]

const titles: Record<string, string> = {
  '/dashboard': 'Overview',
  '/documents': 'Documents',
  '/profile': 'Profile & settings',
  '/research-workspace': 'Research Workspace',
  '/activity': 'Activity',
  '/saved-research': 'Saved Research',
  '/research-history': 'Research History',
  '/judicial-intelligence': 'Judicial Intelligence',
  '/judgment-understanding': 'Judgment Understanding',
  '/legal-evidence': 'Legal Evidence',
  '/case-comparison': 'Case Comparison',
  '/scenario-analysis': 'Case Scenario Analysis',
  '/mock-hearing': 'Mock Hearing',
  '/advocacy-assistant': 'Persuasive Advocacy',
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U'
}

export default function Layout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  function searchDocuments(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const query = String(form.get('q') || '').trim()
    navigate(query ? `/documents?q=${encodeURIComponent(query)}` : '/documents')
    setSidebarOpen(false)
  }

  async function signOut() {
    setLogoutError('')
    try {
      await logout()
      navigate('/login', { replace: true })
    } catch {
      setLogoutError('Sign out could not reach the server. Please try again.')
    } finally {
      setSidebarOpen(false)
    }
  }

  function renderLinks(items: typeof primaryLinks) {
    return items.map(({ to, label, icon, end }) => (
      <NavLink key={to} to={to} end={end} title={label} aria-label={label} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
        <Icon name={icon} size={17} /><span>{label}</span>
      </NavLink>
    ))
  }

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
        <Link className="brand" to="/dashboard" aria-label="LegalPilot AI workspace home">
          <span className="brand-mark"><Icon name="scales" size={19} /></span>
          <span className="brand-name">LegalPilot<span>AI</span></span>
        </Link>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section">
            <div className="nav-section-title">Workspace</div>
            {renderLinks(primaryLinks)}
          </div>
          <div className="nav-section">
            <div className="nav-section-title">Research</div>
            {renderLinks(researchLinks)}
          </div>
          <div className="nav-section">
            <div className="nav-section-title">Legal Intelligence</div>
            {intelligenceLinks.map(({ to, label, icon, available }) => (
              <NavLink key={to} to={to} title={label} aria-label={label} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <Icon name={icon} size={17} /><span>{label}</span>{!available && <span className="nav-soon">Soon</span>}
              </NavLink>
            ))}
          </div>
          <div className="nav-section">
            <div className="nav-section-title">Case Preparation</div>
            {preparationLinks.map(({ to, label, icon }) => (
              <NavLink key={to} to={to} title={label} aria-label={label} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <Icon name={icon} size={17} /><span>{label}</span><span className="nav-soon">Soon</span>
              </NavLink>
            ))}
          </div>
        </nav>
        <div className="sidebar-bottom">
          <NavLink to="/profile" title="Profile & settings" aria-label="Profile & settings" onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            <Icon name="user" size={17} /><span>Profile & settings</span>
          </NavLink>
          <button className="nav-link signout-link" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}><Icon name="logout" size={17} /><span>Sign out</span></button>
          <button className="nav-link collapse-link" onClick={() => setSidebarCollapsed((collapsed) => !collapsed)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <Icon name="chevron" size={17} /><span>{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
          </button>
          {logoutError && <p className="sidebar-error" role="alert">{logoutError}</p>}
        </div>
      </aside>
      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button>
          <div className="topbar-title">{titles[location.pathname] || 'LegalPilot AI'}</div>
          <button className="mobile-search-trigger" type="button" aria-label={mobileSearchOpen ? 'Close document search' : 'Open document search'} onClick={() => setMobileSearchOpen((open) => !open)}><Icon name={mobileSearchOpen ? 'close' : 'search'} size={17} /></button>
          <form className={`global-search${mobileSearchOpen ? ' mobile-search-open' : ''}`} role="search" onSubmit={(event) => { searchDocuments(event); setMobileSearchOpen(false) }}>
            <Icon name="search" size={17} />
            <input name="q" aria-label="Search documents" placeholder="Search documents..." />
            <kbd>Enter</kbd>
          </form>
          <button className="notification-unavailable" type="button" aria-label="Notifications unavailable" title="Notifications aren't available yet" disabled><Icon name="bell" size={17} /><span>Notifications unavailable</span></button>
          <details className="account-menu">
            <summary aria-label="Open account menu">
              <span className="avatar">{initials(user?.full_name || '')}</span>
              <span className="account-name">{user?.full_name || 'Account'}</span>
              <span className="account-chevron">⌄</span>
            </summary>
            <div className="account-dropdown">
              <div className="account-identity"><strong>{user?.full_name}</strong><small>{user?.email}</small></div>
              <Link to="/profile"><Icon name="user" size={16} />Account settings</Link>
              <button onClick={() => void signOut()}><Icon name="logout" size={16} />Sign out</button>
            </div>
          </details>
        </header>
        <div className="content"><Outlet /></div>
      </main>
    </div>
  )
}
