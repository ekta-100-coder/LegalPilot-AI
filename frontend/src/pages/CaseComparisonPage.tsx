import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../api'
import { Button, EmptyState, Notice, PageHeader } from '../components/ui'

type Document = {
  id: string
  original_filename: string
  status: string
}

type ComparisonFinding = {
  area: 'facts' | 'legal_issues' | 'arguments' | 'court_reasoning' | 'outcomes' | 'legal_principles'
  observation: string
  case_a_paragraphs: number[]
  case_b_paragraphs: number[]
  confidence: 'high' | 'medium' | 'low'
}

type CaseComparison = {
  id: string
  case_a: { id: string; title: string }
  case_b: { id: string; title: string }
  created_at: string
  similarity_count: number
  difference_count: number
  model_name: string
  result: {
    similarities: ComparisonFinding[]
    differences: ComparisonFinding[]
  }
}

type CaseComparisonSummary = Omit<CaseComparison, 'model_name' | 'result'>

function failureMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 409) {
      return 'Both judgments must be processed and analyzed first. Run Judgment Understanding for each, then compare them.'
    }
    if (error.response?.status === 404) return 'One of the selected judgments is unavailable.'
    if (error.response?.status === 503) return 'AI comparison is temporarily unavailable. Please try again later.'
  }
  return 'The judgments could not be compared. Please try again.'
}

export default function CaseComparisonPage() {
  const queryClient = useQueryClient()
  const [caseAId, setCaseAId] = useState('')
  const [caseBId, setCaseBId] = useState('')
  const [activeComparisonId, setActiveComparisonId] = useState('')

  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get<Document[]>('/documents')).data,
    retry: false,
  })
  const history = useQuery({
    queryKey: ['case-comparisons'],
    queryFn: async () => (await api.get<CaseComparisonSummary[]>('/case-comparisons')).data,
    retry: false,
  })
  const readyDocuments = (documents.data || []).filter((document) => document.status === 'completed')
  useEffect(() => {
    if (!caseAId && readyDocuments.length) setCaseAId(readyDocuments[0].id)
    if (!caseBId && readyDocuments.length > 1) setCaseBId(readyDocuments[1].id)
  }, [caseAId, caseBId, readyDocuments])

  const detail = useQuery({
    queryKey: ['case-comparison', activeComparisonId],
    queryFn: async () => (await api.get<CaseComparison>(`/case-comparisons/${activeComparisonId}`)).data,
    enabled: Boolean(activeComparisonId),
    retry: false,
  })
  const compare = useMutation({
    mutationFn: async () => (
      await api.post<CaseComparison>('/case-comparisons', { document_ids: [caseAId, caseBId] })
    ).data,
    onSuccess: async (result) => {
      setActiveComparisonId(result.id)
      queryClient.setQueryData(['case-comparison', result.id], result)
      await queryClient.invalidateQueries({ queryKey: ['case-comparisons'] })
    },
  })

  const activeComparison = detail.data
  const caseAName = readyDocuments.find((document) => document.id === caseAId)?.original_filename
  const caseBName = readyDocuments.find((document) => document.id === caseBId)?.original_filename

  return (
    <div>
      <PageHeader
        eyebrow="Legal intelligence"
        title="Case Comparison"
        description="Compare two analyzed judgments and review source-linked similarities and differences."
      />
      <Notice kind="info">
        AI-generated comparisons are research aids, not legal conclusions. Each finding links to extracted source
        paragraphs; verify the passages and context in the original PDFs.
      </Notice>

      <section className="surface comparison-controls">
        <div className="comparison-selects">
          <label className="field" htmlFor="comparison-case-a">First judgment</label>
          <select
            id="comparison-case-a"
            value={caseAId}
            onChange={(event) => setCaseAId(event.target.value)}
            disabled={documents.isPending || readyDocuments.length < 2}
          >
            {readyDocuments.map((document) => (
              <option key={document.id} value={document.id}>{document.original_filename}</option>
            ))}
          </select>
          <label className="field" htmlFor="comparison-case-b">Second judgment</label>
          <select
            id="comparison-case-b"
            value={caseBId}
            onChange={(event) => setCaseBId(event.target.value)}
            disabled={documents.isPending || readyDocuments.length < 2}
          >
            {readyDocuments.map((document) => (
              <option key={document.id} value={document.id}>{document.original_filename}</option>
            ))}
          </select>
        </div>
        {documents.isPending ? (
          <p role="status">Loading your judgments…</p>
        ) : documents.isError ? (
          <Notice kind="error">Your judgments could not be loaded. Please try again.</Notice>
        ) : readyDocuments.length < 2 ? (
          <EmptyState
            icon="file"
            title="Two processed judgments are required"
            description="Upload at least two text-based PDFs in your document library before comparing cases."
            action={<Link className="button button-secondary" to="/documents">Go to document library</Link>}
          />
        ) : (
          <div className="comparison-action">
            <span>{caseAName || 'First judgment'} <b>vs.</b> {caseBName || 'Second judgment'}</span>
            <Button
              onClick={() => compare.mutate()}
              disabled={!caseAId || !caseBId || caseAId === caseBId || compare.isPending}
            >
              {compare.isPending ? 'Comparing judgments…' : 'Compare judgments'}
            </Button>
          </div>
        )}
      </section>

      {compare.isError && <Notice kind="error">{failureMessage(compare.error)}</Notice>}
      {history.isError && <Notice kind="error">Saved comparisons could not be loaded. Please try again.</Notice>}
      {detail.isError && <Notice kind="error">The saved comparison could not be loaded. Please try again.</Notice>}
      {detail.isPending && activeComparisonId && <p role="status">Loading saved comparison…</p>}

      {activeComparison && (
        <section className="comparison-result">
          <div className="comparison-result-heading">
            <div>
              <span className="eyebrow">Saved comparison</span>
              <h2>{activeComparison.case_a.title} <span>vs.</span> {activeComparison.case_b.title}</h2>
            </div>
            <span>{activeComparison.similarity_count} similarities · {activeComparison.difference_count} differences</span>
          </div>
          <ComparisonFindings
            title="Similarities"
            emptyText="No supported similarities were identified."
            caseA={activeComparison.case_a}
            caseB={activeComparison.case_b}
            findings={activeComparison.result.similarities}
          />
          <ComparisonFindings
            title="Differences"
            emptyText="No supported differences were identified."
            caseA={activeComparison.case_a}
            caseB={activeComparison.case_b}
            findings={activeComparison.result.differences}
          />
          <p className="comparison-source-note">
            Extracted paragraph numbers are source references, not official court paragraph numbering.
          </p>
        </section>
      )}

      <section className="surface comparison-history">
        <div><span className="eyebrow">Your workspace</span><h2>Saved comparisons</h2></div>
        {history.isPending ? (
          <p role="status">Loading saved comparisons…</p>
        ) : history.data?.length ? (
          <ul>
            {history.data.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.case_a.title} <span>vs.</span> {item.case_b.title}</strong>
                  <small>{item.similarity_count} similarities · {item.difference_count} differences</small>
                </div>
                <Button
                  variant="secondary"
                  className="button-small"
                  aria-label={`Open comparison of ${item.case_a.title} and ${item.case_b.title}`}
                  onClick={() => setActiveComparisonId(item.id)}
                >
                  Open
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="comparison-history-empty">No saved comparisons yet. New comparisons are saved automatically.</p>
        )}
      </section>
    </div>
  )
}

function ComparisonFindings({
  title,
  emptyText,
  caseA,
  caseB,
  findings,
}: {
  title: string
  emptyText: string
  caseA: CaseComparison['case_a']
  caseB: CaseComparison['case_b']
  findings: ComparisonFinding[]
}) {
  return (
    <section className="comparison-findings">
      <h3>{title} <span>{findings.length}</span></h3>
      {findings.length ? findings.map((finding, index) => (
        <article className="surface comparison-finding" key={`${finding.area}-${index}`}>
          <div className="comparison-finding-heading">
            <span>{finding.area.replace(/_/g, ' ')}</span>
            <small>{finding.confidence} confidence</small>
          </div>
          <p>{finding.observation}</p>
          <div className="comparison-citations">
            <div>
              <strong>{caseA.title}</strong>
              {finding.case_a_paragraphs.map((number) => (
                <Link
                  key={number}
                  to={`/documents/${caseA.id}/paragraphs/${number}`}
                  aria-label={`${caseA.title}, extracted paragraph ${number}`}
                >
                  P{number}
                </Link>
              ))}
            </div>
            <div>
              <strong>{caseB.title}</strong>
              {finding.case_b_paragraphs.map((number) => (
                <Link
                  key={number}
                  to={`/documents/${caseB.id}/paragraphs/${number}`}
                  aria-label={`${caseB.title}, extracted paragraph ${number}`}
                >
                  P{number}
                </Link>
              ))}
            </div>
          </div>
        </article>
      )) : <p className="comparison-findings-empty">{emptyText}</p>}
    </section>
  )
}
