import { Link } from 'react-router-dom'
import Icon, { type IconName } from '../components/Icons'

const capabilities: { icon: IconName; title: string; description: string }[] = [
  {
    icon: 'scales',
    title: 'Judicial intelligence',
    description: 'Explore judicial decisions with tools designed to bring relevant context into view.',
  },
  {
    icon: 'sparkles',
    title: 'AI judgment analysis',
    description: 'Turn lengthy judgments into structured summaries, issues, and reasoning for review.',
  },
  {
    icon: 'bookmark',
    title: 'Citation intelligence',
    description: 'Keep cited authorities connected to the decisions and questions you are researching.',
  },
  {
    icon: 'search',
    title: 'Legal research',
    description: 'Bring research, saved material, and legal questions together in one workspace.',
  },
  {
    icon: 'file',
    title: 'Case preparation',
    description: 'Organize documents and working notes as you prepare for the next stage of a matter.',
  },
]

const workflow = [
  {
    number: '01',
    title: 'Bring your matter together',
    description: 'Create a focused workspace for the documents and research connected to your work.',
  },
  {
    number: '02',
    title: 'Understand the material',
    description: 'Use AI-assisted analysis to review judgments and surface structure for closer reading.',
  },
  {
    number: '03',
    title: 'Prepare with clarity',
    description: 'Keep useful authorities, findings, and case materials organized for your next step.',
  },
]

export default function LandingPage() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <div className="landing-container landing-nav">
          <Link className="brand landing-brand" to="/" aria-label="LegalPilot AI home">
            <span className="brand-mark"><Icon name="scales" size={19} /></span>
            <span className="brand-name">LegalPilot<span>AI</span></span>
          </Link>
          <nav className="landing-nav-links" aria-label="Main navigation">
            <a href="#capabilities">Platform</a>
            <a href="#workflow">How it works</a>
          </nav>
          <div className="landing-nav-actions">
            <Link className="landing-signin" to="/login">Sign In</Link>
            <Link className="button landing-nav-cta" to="/register">Get Started<Icon name="chevron" size={16} /></Link>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-container landing-hero-grid">
          <div className="landing-hero-copy">
            <span className="landing-eyebrow"><span />LEGAL WORK, IN FOCUS</span>
            <h1>Clarity for the work that <em>moves law forward.</em></h1>
            <p>LegalPilot AI brings legal research, judgment analysis, and case preparation into one considered workspace—so you can focus on the substance of your work.</p>
            <div className="landing-hero-actions">
              <Link className="button landing-primary-cta" to="/register">Get Started<Icon name="chevron" size={17} /></Link>
              <Link className="landing-secondary-cta" to="/login">Sign In to your workspace</Link>
            </div>
            <div className="landing-trust-note"><Icon name="shield" size={16} />Built to support legal professionals, with you in control.</div>
          </div>

          <div className="landing-visual" aria-hidden="true">
            <div className="landing-visual-orbit landing-visual-orbit-outer" />
            <div className="landing-visual-orbit landing-visual-orbit-inner" />
            <div className="landing-preview">
              <div className="landing-preview-top">
                <span className="landing-preview-mark"><Icon name="scales" size={15} /></span>
                <span>MATTER WORKSPACE</span>
                <span className="landing-preview-status"><i /> READY TO REVIEW</span>
              </div>
              <div className="landing-preview-body">
                <div className="landing-preview-sidebar">
                  <span className="landing-preview-sidebar-title">YOUR WORKSPACE</span>
                  <span className="landing-preview-nav-item active"><Icon name="overview" size={14} />Overview</span>
                  <span className="landing-preview-nav-item"><Icon name="file" size={14} />Documents</span>
                  <span className="landing-preview-nav-item"><Icon name="search" size={14} />Research</span>
                  <span className="landing-preview-nav-item"><Icon name="bookmark" size={14} />Authorities</span>
                </div>
                <div className="landing-preview-content">
                  <span className="landing-preview-kicker">AI-ASSISTED REVIEW</span>
                  <h2>Judgment analysis</h2>
                  <p>A structured view to support careful reading.</p>
                  <div className="landing-preview-insight">
                    <span className="landing-preview-insight-icon"><Icon name="sparkles" size={16} /></span>
                    <div><strong>Key reasoning</strong><span>Review the court’s reasoning alongside the source text.</span></div>
                    <Icon name="chevron" size={15} />
                  </div>
                  <div className="landing-preview-lines"><i /><i /><i /></div>
                  <div className="landing-preview-citation"><Icon name="bookmark" size={14} /><span>Connected authorities</span><Icon name="chevron" size={14} /></div>
                </div>
              </div>
              <div className="landing-preview-footer"><Icon name="shield" size={13} />Your research. Your judgment.</div>
            </div>
            <div className="landing-float-card landing-float-card-top"><span><Icon name="sparkles" size={15} /></span><div><strong>Structured insight</strong><small>Work through judgments with focus</small></div></div>
            <div className="landing-float-card landing-float-card-bottom"><span><Icon name="bookmark" size={15} /></span><div><strong>Research, connected</strong><small>Keep authorities close at hand</small></div></div>
          </div>
        </div>
      </section>

      <section className="landing-capabilities" id="capabilities">
        <div className="landing-container">
          <div className="landing-section-heading">
            <span className="landing-eyebrow">A MORE CONSIDERED WORKSPACE</span>
            <h2>Everything you need to move from research to readiness.</h2>
            <p>Purposeful tools for the connected stages of legal work—designed to help you stay oriented and in control.</p>
          </div>
          <div className="landing-capability-grid">
            {capabilities.map(({ icon, title, description }) => (
              <article className="landing-capability-card" key={title}>
                <span className="landing-capability-icon"><Icon name={icon} size={19} /></span>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className="landing-card-rule" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-workflow" id="workflow">
        <div className="landing-container landing-workflow-grid">
          <div className="landing-section-heading landing-workflow-heading">
            <span className="landing-eyebrow">A CLEARER WAY THROUGH</span>
            <h2>From the first document to a more prepared next step.</h2>
            <p>LegalPilot AI helps make the shape of your work easier to see, without taking judgment out of your hands.</p>
            <Link className="landing-text-link" to="/register">Create your workspace<Icon name="chevron" size={16} /></Link>
          </div>
          <ol className="landing-workflow-list">
            {workflow.map(({ number, title, description }) => (
              <li key={number}>
                <span className="landing-workflow-number">{number}</span>
                <div><h3>{title}</h3><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="landing-final-cta">
        <div className="landing-container landing-final-cta-inner">
          <div><span className="landing-eyebrow">YOUR NEXT STEP, BETTER PREPARED</span><h2>Make room for clearer legal work.</h2><p>Start building a more focused workspace for your research and case preparation.</p></div>
          <Link className="button landing-final-button" to="/register">Get Started<Icon name="chevron" size={17} /></Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container">
          <div className="landing-footer-main">
            <div className="landing-footer-brand">
              <Link className="brand landing-brand" to="/" aria-label="LegalPilot AI home">
                <span className="brand-mark"><Icon name="scales" size={19} /></span>
                <span className="brand-name">LegalPilot<span>AI</span></span>
              </Link>
              <p>Thoughtful technology for the practice of law.</p>
            </div>
            <div className="landing-footer-links">
              <a href="#capabilities">Platform</a>
              <a href="#workflow">How it works</a>
              <Link to="/login">Sign In</Link>
              <Link to="/register">Get Started</Link>
            </div>
          </div>
          <div className="landing-footer-bottom">
            <span>© {new Date().getFullYear()} LegalPilot AI</span>
            <span>AI-assisted research is a tool for legal professionals. Review source materials and verify conclusions independently.</span>
          </div>
        </div>
      </footer>
    </main>
  )
}
