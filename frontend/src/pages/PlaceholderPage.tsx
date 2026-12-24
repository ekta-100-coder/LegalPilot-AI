import { Link } from 'react-router-dom'
import Icon from '../components/Icons'
import { PageHeader } from '../components/ui'

export default function PlaceholderPage({ name }: { name: string }) {
  const isResearchSection = ['Research Workspace', 'Saved Research', 'Research History', 'Research Assistant'].includes(name)
  const descriptions: Record<string, string> = {
    'Research Workspace': 'A focused space for organizing future legal research sessions.',
    'Saved Research': 'A future home for saved judgments, notes, and research collections.',
    'Research History': 'A future timeline of research sessions and work in progress.',
    'Judicial Intelligence': 'Future court-level insights based on verified legal data sources.',
    'Judgment Understanding': 'A planned way to navigate judgment context and structure.',
    'Legal Evidence Retrieval': 'A planned workflow for locating relevant legal passages with source context.',
    'Case Comparison': 'A future side-by-side view of judgments and case facts.',
    'Research Assistant': 'A planned guided legal research experience.',
    'Case Scenario Analysis': 'A future workspace for considering case scenarios and perspectives.',
    'Mock Hearing': 'A planned practice environment for hearing preparation.',
    'Persuasive Advocacy': 'A future toolkit for organizing advocacy and case narratives.',
  }
  const description = descriptions[name] || 'A planned capability in the LegalPilot workspace.'
  return (
    <div>
      <PageHeader eyebrow={isResearchSection ? 'Research' : 'Future module'} title={name} description={description} />
      <section className="unavailable-panel">
        <span className="unavailable-icon"><Icon name={isResearchSection ? 'search' : 'scales'} size={25} /></span>
        <span className="coming-soon">COMING SOON</span>
        <h2>{name} is not available yet</h2>
        <p>This area is reserved for a future module. No research, analysis, or AI actions are active here.</p>
        <Link to="/documents" className="button button-secondary"><Icon name="file" size={16} />Go to your documents</Link>
        <small>Future module · Planned</small>
        <span className="visually-hidden">No legal generation or research logic is active.</span>
      </section>
    </div>
  )
}
