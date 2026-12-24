import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icons'

export default function AuthFrame({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Link className="brand auth-brand" to="/login">
          <span className="brand-mark"><Icon name="scales" size={19} /></span>
          <span className="brand-name">LegalPilot<span>AI</span></span>
        </Link>
        <div className="auth-brand-copy">
          <span className="auth-overline"><span />LEGAL WORK, IN FOCUS</span>
          <h2>A considered space for your legal work.</h2>
          <p>Keep judgments and research materials organized in one secure workspace.</p>
        </div>
        <div className="auth-brand-footer"><Icon name="shield" size={16} />Private workspace · Built for legal professionals</div>
      </section>
      <section className="auth-main">
        <div className="auth-form-wrap">
          {children}
          <div className="auth-switch">{footer}</div>
        </div>
        <div className="auth-legal">By continuing, you agree to use this workspace in accordance with your organization's policies.</div>
      </section>
    </main>
  )
}
