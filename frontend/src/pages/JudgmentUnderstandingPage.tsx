import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../api'
import { Button, EmptyState, Notice, PageHeader, StatusBadge } from '../components/ui'

type Document = {
  id: string
  original_filename: string
  status: string
}

type Finding = {
  text: string
  evidence_paragraphs: number[]
  confidence: 'high' | 'medium' | 'low'
}

type Understanding = {
  case_title: Finding | null
  citation: Finding | null
  court: Finding | null
  decision_date: Finding | null
  facts: Finding[]
  issues: Finding[]
  party_arguments: Finding[]
  statutes: Finding[]
  reasoning: Finding[]
  final_decision: Finding | null
  legal_principles: Finding[]
  important_paragraphs: Finding[]
  concise_summary: Finding
  standard_summary: Finding
  detailed_summary: Finding
}

type SourceParagraph = {
  paragraph_number: number
  page_number: number
  text: string
}

type Analysis = {
  id: string
  document_id: string
  model_name: string
  result: Understanding
  source_paragraphs: SourceParagraph[]
  created_at: string
  updated_at: string
}

function isNotAnalyzed(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 404
}

export default function JudgmentUnderstandingPage() {
  const queryClient = useQueryClient()
  const [documentId, setDocumentId] = useState('')
  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get<Document[]>('/documents')).data,
    retry: false,
  })
  const readyDocuments = (documents.data || []).filter((document) => document.status === 'completed')

  useEffect(() => {
    if (!documentId && readyDocuments.length) setDocumentId(readyDocuments[0].id)
  }, [documentId, readyDocuments])

  const analysis = useQuery({
    queryKey: ['judgment-understanding', documentId],
    queryFn: async () => (await api.get<Analysis>(`/documents/${documentId}/understanding`)).data,
    enabled: Boolean(documentId),
    retry: false,
  })
  const analyze = useMutation({
    mutationFn: async () => (await api.post<Analysis>(`/documents/${documentId}/understanding`)).data,
    onSuccess: (result) => {
      queryClient.setQueryData(['judgment-understanding', documentId], result)
    },
  })

  const sources = useMemo(
    () => new Map((analysis.data?.source_paragraphs || []).map((item) => [item.paragraph_number, item])),
    [analysis.data],
  )
  const result = analysis.data?.result
  const metadata = result
    ? [
        ['Case title', result.case_title],
        ['Citation', result.citation],
        ['Court', result.court],
        ['Decision date', result.decision_date],
      ] as const
    : []

  return (
    <div>
      <PageHeader
        eyebrow="Legal intelligence"
        title="Judgment understanding"
        description="Explore a source-grounded summary and structured analysis of an uploaded judgment."
      />

      <section className="surface judgment-controls">
        <label className="field" htmlFor="judgment-document">Judgment document</label>
        {documents.isPending ? (
          <p role="status">Loading your documents…</p>
        ) : documents.isError ? (
          <Notice kind="error">Your documents could not be loaded. Check your connection and try again.</Notice>
        ) : readyDocuments.length === 0 ? (
          <EmptyState
            icon="file"
            title="No processed judgments yet"
            description="Upload a text-based PDF before starting a source-grounded analysis."
            action={<Link className="button button-secondary" to="/documents">Go to document library</Link>}
          />
        ) : (
          <>
            <select
              id="judgment-document"
              value={documentId}
              onChange={(event) => {
                setDocumentId(event.target.value)
                analyze.reset()
              }}
            >
              {readyDocuments.map((document) => (
                <option key={document.id} value={document.id}>{document.original_filename}</option>
              ))}
            </select>
            <div className="judgment-action-row">
              {documents.data?.filter((document) => document.status !== 'completed').length ? (
                <span className="judgment-processing-note">Only ready PDFs can be analyzed.</span>
              ) : <span />}
              <Button onClick={() => analyze.mutate()} disabled={!documentId || analyze.isPending}>
                {analyze.isPending ? 'Analyzing judgment…' : analysis.data ? 'Analyze again' : 'Analyze judgment'}
              </Button>
            </div>
          </>
        )}
      </section>

      {analyze.isError && (
        <Notice kind="error">
          Judgment analysis could not be completed. Check that AI analysis is configured, then try again later.
        </Notice>
      )}
      {analysis.isError && !isNotAnalyzed(analysis.error) && (
        <Notice kind="error">The saved analysis could not be loaded. Please try again.</Notice>
      )}
      {analysis.isPending && documentId && <p role="status">Loading saved analysis…</p>}

      {result && analysis.data && (
        <>
          <Notice kind="info">
            AI-generated analysis; verify each cited passage against the original judgment before relying on it.
            Paragraph numbers below are extraction references, not official court paragraph numbers.
          </Notice>
          <section className="surface judgment-analysis">
            <div className="judgment-result-heading">
              <div>
                <span className="eyebrow">Analysis overview</span>
                <h2>{metadata[0][1]?.text || 'Judgment analysis'}</h2>
                {metadata.slice(1).map(([label, finding]) => finding && (
                  <span className="judgment-meta" key={label}>{label}: {finding.text}</span>
                ))}
              </div>
              <StatusBadge status="completed" />
            </div>

            <section className="judgment-summary-grid" aria-label="Judgment summaries">
              {([
                ['Concise summary', result.concise_summary],
                ['Standard summary', result.standard_summary],
                ['Detailed summary', result.detailed_summary],
              ] as const).map(([title, finding]) => (
                <article className="judgment-summary" key={title}>
                  <h3>{title}</h3>
                  <FindingText finding={finding} sources={sources} />
                </article>
              ))}
            </section>

            <div className="judgment-sections">
              <FindingList title="Facts of the case" findings={result.facts} sources={sources} />
              <FindingList title="Issues before the court" findings={result.issues} sources={sources} />
              <FindingList title="Arguments of the parties" findings={result.party_arguments} sources={sources} />
              <FindingList title="Relevant statutes" findings={result.statutes} sources={sources} />
              <FindingList title="Judicial reasoning" findings={result.reasoning} sources={sources} />
              <FindingList title="Final decision" findings={result.final_decision ? [result.final_decision] : []} sources={sources} />
              <FindingList title="Legal principles" findings={result.legal_principles} sources={sources} />
              <FindingList title="Important paragraphs" findings={result.important_paragraphs} sources={sources} />
            </div>
          </section>

          <section className="judgment-sources" aria-labelledby="judgment-sources-title">
            <div className="judgment-sources-heading">
              <div><span className="eyebrow">Source traceability</span><h2 id="judgment-sources-title">Cited source paragraphs</h2></div>
              <span>{sources.size} cited {sources.size === 1 ? 'paragraph' : 'paragraphs'}</span>
            </div>
            {analysis.data.source_paragraphs.map((paragraph) => (
              <article className="judgment-source" id={`source-p${paragraph.paragraph_number}`} key={paragraph.paragraph_number}>
                <h3>Extracted paragraph {paragraph.paragraph_number} <span>Page {paragraph.page_number}</span></h3>
                <p>{paragraph.text}</p>
              </article>
            ))}
            <p className="judgment-source-note">Confirm cited text and context in the original PDF before using this AI-generated analysis.</p>
          </section>
        </>
      )}
    </div>
  )
}

function FindingText({ finding, sources }: { finding: Finding; sources: Map<number, SourceParagraph> }) {
  return (
    <>
      <p>{finding.text}</p>
      <FindingSources finding={finding} sources={sources} />
    </>
  )
}

function FindingList({
  title,
  findings,
  sources,
}: {
  title: string
  findings: Finding[]
  sources: Map<number, SourceParagraph>
}) {
  if (!findings.length) return null
  return (
    <section className="judgment-finding-group">
      <h3>{title}</h3>
      <ul>
        {findings.map((finding, index) => (
          <li key={`${title}-${index}`}><FindingText finding={finding} sources={sources} /></li>
        ))}
      </ul>
    </section>
  )
}

function FindingSources({ finding, sources }: { finding: Finding; sources: Map<number, SourceParagraph> }) {
  return (
    <div className="judgment-finding-meta">
      <span className={`confidence confidence-${finding.confidence}`}>{finding.confidence} confidence</span>
      <span>Sources: {finding.evidence_paragraphs.map((number, index) => {
        const source = sources.get(number)
        return (
          <span key={number}>
            {index > 0 && ', '}
            {source ? <a href={`#source-p${number}`}>P{number} · page {source.page_number}</a> : `P${number}`}
          </span>
        )
      })}</span>
    </div>
  )
}
