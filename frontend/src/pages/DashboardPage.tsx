import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { api } from '../api'
import Icon from '../components/Icons'
import { DocumentStatusChart, UploadActivityChart } from '../components/Charts'
import { EmptyState, PageHeader, StatusBadge } from '../components/ui'

type Document = {
  id: string
  original_filename: string
  file_size: number
  status: string
  created_at: string
  updated_at: string
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export default function DashboardPage() {
  const { user } = useAuth()
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get<Document[]>('/documents')).data,
  })
  const data = documents.data || []
  const processing = data.filter((document) => document.status === 'processing').length
  const completed = data.filter((document) => document.status === 'completed').length
  const recent = data.slice(0, 5)
  const firstName = user?.full_name.trim().split(/\s+/)[0] || 'there'
  const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

  return (
    <div className="dashboard-page">
      <PageHeader eyebrow="Your workspace" title={`Good to see you, ${firstName}`} description="Your legal research workspace, organized in one place." actions={<span className="date-chip"><Icon name="calendar" size={15} />{today}</span>} />

      <section className="welcome-panel">
        <div className="welcome-copy">
          <div className="welcome-kicker"><span className="welcome-dot" />WORKSPACE READY</div>
          <h2>Start with the cases that matter.</h2>
          <p>Upload a judgment to add it to your private document library. PDF text extraction runs securely in your workspace.</p>
          <div className="welcome-actions">
            <Link to="/documents" className="button button-light"><Icon name="upload" size={17} />Upload a judgment</Link>
            <Link to="/research-workspace" className="welcome-secondary">Research workspace <Icon name="chevron" size={16} /></Link>
          </div>
        </div>
        <div className="welcome-mark" aria-hidden="true"><Icon name="scales" size={80} /></div>
      </section>

      <section className="overview-section" aria-label="Workspace overview">
        <div className="section-heading">
          <div><h2>Workspace overview</h2><p>Your document activity at a glance</p></div>
          <Link className="text-link" to="/documents">View library <Icon name="chevron" size={15} /></Link>
        </div>
        {documents.isPending ? (
          <div className="stats-grid" aria-label="Loading workspace overview">
            {[1, 2, 3].map((item) => <div className="stat-card skeleton" key={item}><span /><strong /><small /></div>)}
          </div>
        ) : documents.isError ? (
          <div className="inline-error">Workspace overview is temporarily unavailable. Try refreshing the page.</div>
        ) : (
          <div className="stats-grid">
            <article className="stat-card"><span className="stat-icon blue"><Icon name="file" /></span><div><small>Total documents</small><strong>{data.length}</strong><span>in your library</span></div></article>
            <article className="stat-card"><span className="stat-icon green"><Icon name="check" /></span><div><small>Ready to review</small><strong>{completed}</strong><span>text extraction complete</span></div></article>
            <article className="stat-card"><span className="stat-icon amber"><Icon name="clock" /></span><div><small>Processing</small><strong>{processing}</strong><span>currently being prepared</span></div></article>
          </div>
        )}
      </section>

      {documents.data && (
        <div className="dashboard-charts">
          <UploadActivityChart documents={data} />
          <DocumentStatusChart documents={data} />
        </div>
      )}
      {documents.isPending && <div className="chart-skeletons" aria-label="Loading document analytics"><div /><div /></div>}

      <div className="dashboard-columns">
        <section className="surface recent-documents">
          <div className="section-heading compact">
            <div><h2>Recent documents</h2><p>Latest additions to your library</p></div>
            <Link className="icon-link" to="/documents" aria-label="Open document library"><Icon name="chevron" /></Link>
          </div>
          {documents.isPending ? (
            <div className="list-skeleton"><span /><span /><span /></div>
          ) : documents.isError ? (
            <div className="table-inline-error">Documents could not be loaded.</div>
          ) : recent.length === 0 ? (
            <EmptyState icon="file" title="No documents yet" description="Upload a judgment to see it here." action={<Link className="button button-secondary button-small" to="/documents"><Icon name="upload" size={15} />Upload PDF</Link>} />
          ) : (
            <div className="recent-list">
              {recent.map((document) => (
                <Link className="recent-row" to="/documents" key={document.id}>
                  <span className="pdf-icon">PDF</span>
                  <span className="recent-title"><strong title={document.original_filename}>{document.original_filename}</strong><small>{formatDate(document.created_at)}</small></span>
                  <StatusBadge status={document.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="dashboard-aside">
          <div className="surface activity-panel">
            <div className="section-heading compact"><div><h2>Recent activity</h2><p>Latest workspace updates</p></div></div>
            {documents.isPending ? <div className="list-skeleton short"><span /><span /></div> : documents.isError ? (
              <p className="muted-copy">Activity could not be loaded right now.</p>
            ) : recent.length ? (
              <div className="activity-list">
                {recent.slice(0, 3).map((document) => (
                  <div className="activity-row" key={document.id}>
                    <span className={`activity-icon ${document.status === 'failed' ? 'activity-failed' : ''}`}><Icon name={document.status === 'completed' ? 'check' : document.status === 'failed' ? 'alert' : 'upload'} size={15} /></span>
                    <div><p>{document.status === 'completed' ? 'Document ready' : document.status === 'failed' ? 'Processing failed' : 'Document uploaded'}</p><small>{document.original_filename} · {formatDate(document.updated_at)}</small></div>
                  </div>
                ))}
              </div>
            ) : <p className="muted-copy">Your document activity will appear here.</p>}
          </div>
          <div className="surface saved-card">
            <span className="saved-icon"><Icon name="bookmark" /></span>
            <div><strong>Research overview</strong><p>Saved judgments and research sessions aren't available yet. No research activity is being tracked.</p><Link to="/research-workspace">View workspace status <Icon name="chevron" size={14} /></Link></div>
          </div>
        </section>
      </div>

      <section className="quick-access">
        <div className="section-heading compact"><div><h2>Quick actions</h2><p>Pick up where you left off</p></div></div>
        <div className="quick-links">
          <Link to="/documents"><span><Icon name="upload" /></span><div><strong>Upload a judgment</strong><small>Add a PDF to your library</small></div><Icon name="chevron" size={16} /></Link>
          <Link to="/research-assistant"><span><Icon name="search" /></span><div><strong>Start legal research</strong><small>Research Assistant · Coming soon</small></div><Icon name="chevron" size={16} /></Link>
          <Link to="/research-workspace"><span><Icon name="sparkles" /></span><div><strong>Open research workspace</strong><small>Coming soon</small></div><Icon name="chevron" size={16} /></Link>
          <Link to="/activity"><span><Icon name="history" /></span><div><strong>View recent activity</strong><small>Document updates from your workspace</small></div><Icon name="chevron" size={16} /></Link>
        </div>
      </section>
    </div>
  )
}
