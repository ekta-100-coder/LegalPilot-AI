import { EmptyState } from './ui'

export type ChartDocument = { status: string; created_at: string }

const statusColors: Record<string, string> = {
  completed: '#5e9074',
  processing: '#c19a55',
  failed: '#b76f69',
  uploaded: '#6f8eae',
}

const statusLabels: Record<string, string> = {
  completed: 'Ready',
  processing: 'Processing',
  failed: 'Failed',
  uploaded: 'Uploaded',
}

export function UploadActivityChart({ documents }: { documents: ChartDocument[] }) {
  const now = new Date()
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now)
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (6 - index))
    return date
  })
  const counts = days.map((date) => documents.filter((document) => {
    const uploaded = new Date(document.created_at)
    return uploaded.getFullYear() === date.getFullYear()
      && uploaded.getMonth() === date.getMonth()
      && uploaded.getDate() === date.getDate()
  }).length)
  const highest = Math.max(1, ...counts)
  const chartHeight = 107
  const baseY = 133

  return (
    <section className="surface chart-card">
      <div className="chart-heading"><div><h2>Document upload activity</h2><p>Uploads in the last 7 days</p></div><span className="chart-period">7 days</span></div>
      {counts.some((count) => count > 0) ? (
        <svg className="upload-chart" viewBox="0 0 640 174" role="img" aria-label="Bar chart showing document uploads for the last seven days">
          {[0, 1, 2, 3].map((step) => {
            const y = baseY - (chartHeight / 3) * step
            return <g key={step}><line x1="34" y1={y} x2="625" y2={y} className="chart-gridline" /><text x="25" y={y + 3} textAnchor="end" className="chart-axis-label">{Math.round((highest / 3) * step)}</text></g>
          })}
          {counts.map((count, index) => {
            const x = 62 + index * 82
            const height = count === 0 ? 2 : Math.max(5, (count / highest) * chartHeight)
            return <g key={days[index].toISOString()}><title>{`${count} uploads on ${days[index].toLocaleDateString()}`}</title><rect x={x} y={baseY - height} width="34" height={height} rx="4" className={count ? 'chart-bar' : 'chart-bar chart-bar-empty'} /><text x={x + 17} y="153" textAnchor="middle" className="chart-axis-label">{days[index].toLocaleDateString(undefined, { weekday: 'short' })}</text></g>
          })}
        </svg>
      ) : (
        <div className="chart-empty"><EmptyState icon="chart" title="No uploads this week" description="New document uploads will appear in this chart." /></div>
      )}
    </section>
  )
}

export function DocumentStatusChart({ documents }: { documents: ChartDocument[] }) {
  const statuses = ['completed', 'processing', 'failed', 'uploaded']
    .map((status) => ({ status, count: documents.filter((document) => document.status === status).length }))
    .filter((entry) => entry.count > 0)
  const total = documents.length
  const circumference = 2 * Math.PI * 37
  let offset = 0

  return (
    <section className="surface chart-card status-chart-card">
      <div className="chart-heading"><div><h2>Processing status</h2><p>Current document library</p></div></div>
      {total ? (
        <div className="status-chart-content">
          <div className="donut-wrap">
            <svg viewBox="0 0 100 100" role="img" aria-label={`Donut chart showing processing status for ${total} documents`}>
              <circle cx="50" cy="50" r="37" className="donut-track" />
              {statuses.map(({ status, count }) => {
                const length = (count / total) * circumference
                const segmentOffset = offset
                offset += length
                return <circle key={status} cx="50" cy="50" r="37" fill="none" stroke={statusColors[status]} strokeWidth="9" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-segmentOffset} transform="rotate(-90 50 50)" />
              })}
            </svg>
            <div className="donut-label"><strong>{total}</strong><span>documents</span></div>
          </div>
          <ul className="chart-legend">
            {statuses.map(({ status, count }) => <li key={status}><span className="legend-dot" style={{ backgroundColor: statusColors[status] }} /><span>{statusLabels[status] || status}</span><strong>{count}</strong></li>)}
          </ul>
        </div>
      ) : (
        <div className="chart-empty"><EmptyState icon="chart" title="No status data yet" description="Document processing status will be summarized here." /></div>
      )}
    </section>
  )
}
