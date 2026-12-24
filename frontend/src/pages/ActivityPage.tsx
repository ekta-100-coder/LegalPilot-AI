import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import Icon from '../components/Icons'
import { EmptyState, PageHeader, StatusBadge } from '../components/ui'

type Document = {
  id: string
  original_filename: string
  status: string
  created_at: string
  updated_at: string
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function ActivityPage() {
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get<Document[]>('/documents')).data,
  })
  const activity = [...(documents.data || [])].sort((first, second) => new Date(second.updated_at).getTime() - new Date(first.updated_at).getTime())

  return (
    <div>
      <PageHeader eyebrow="Workspace" title="Activity" description="Recent document uploads and processing updates from your workspace." />
      <section className="surface activity-page">
        <div className="section-heading compact"><div><h2>Document activity</h2><p>Updates reported by your document library</p></div><Link className="text-link" to="/documents">View documents <Icon name="chevron" size={15} /></Link></div>
        {documents.isPending ? (
          <div className="list-skeleton"><span /><span /><span /></div>
        ) : documents.isError ? (
          <div className="activity-load-error" role="alert">Activity couldn't be loaded. Check your connection and try again.</div>
        ) : documents.data.length === 0 ? (
          <EmptyState icon="history" title="No activity yet" description="Uploads and document processing updates will appear here." action={<Link className="button button-secondary button-small" to="/documents"><Icon name="upload" size={15} />Upload a judgment</Link>} />
        ) : (
          <div className="activity-page-list">
            {activity.map((document) => (
              <article className="activity-page-row" key={document.id}>
                <span className={`activity-icon ${document.status === 'failed' ? 'activity-failed' : ''}`}><Icon name={document.status === 'completed' ? 'check' : document.status === 'failed' ? 'alert' : 'upload'} size={15} /></span>
                <div className="activity-page-detail">
                  <strong>{document.status === 'completed' ? 'Document ready' : document.status === 'failed' ? 'Processing failed' : 'Document uploaded'}</strong>
                  <Link to={`/documents?q=${encodeURIComponent(document.original_filename)}`}>{document.original_filename}</Link>
                </div>
                <StatusBadge status={document.status} />
                <time dateTime={document.updated_at}>{formatDate(document.updated_at)}</time>
              </article>
            ))}
          </div>
        )}
        <p className="activity-source-note">This feed reflects the latest document status and update time. Research-session history is not available in Module 0.</p>
      </section>
    </div>
  )
}
