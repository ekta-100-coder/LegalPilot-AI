import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../api'
import { Button, EmptyState, Notice, PageHeader } from '../components/ui'

type EvidenceFinding = {
  document_id: string
  document_title: string
  case_title: string | null
  citation: string | null
  court: string | null
  decision_date: string | null
  paragraph_number: number
  page_number: number
  text: string
  context_before: string | null
  context_after: string | null
  bm25_score: number
  stance: 'supporting' | 'adverse' | 'neutral'
  relevance: 'direct' | 'indirect'
  explanation: string
  confidence: 'high' | 'medium' | 'low'
  source_url: string
}

type SearchResults = {
  query: string
  scoring_method: 'BM25'
  results: EvidenceFinding[]
}

type SavedPassage = {
  id: string
  document_id: string
  document_title: string
  case_title: string | null
  citation: string | null
  court: string | null
  decision_date: string | null
  paragraph_number: number
  page_number: number
  text: string
  note: string | null
  created_at: string
}

type ResearchCollection = {
  id: string
  name: string
  created_at: string
  passages: SavedPassage[]
}

function saveFailureMessage(error: unknown) {
  if (axios.isAxiosError(error) && error.response?.status === 409) {
    return 'That passage is already saved in this collection.'
  }
  return 'The passage could not be saved. Please try again.'
}

export default function LegalEvidencePage() {
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [collectionName, setCollectionName] = useState('')
  const [collectionId, setCollectionId] = useState('')
  const [saved, setSaved] = useState<Record<string, true>>({})

  const collections = useQuery({
    queryKey: ['legal-evidence', 'collections'],
    queryFn: async () => (await api.get<ResearchCollection[]>('/legal-evidence/collections')).data,
    retry: false,
  })
  useEffect(() => {
    if (!collectionId && collections.data?.length) setCollectionId(collections.data[0].id)
  }, [collectionId, collections.data])

  const search = useMutation({
    mutationFn: async (searchQuery: string) => (
      await api.post<SearchResults>('/legal-evidence/search', { query: searchQuery, top_k: 20 })
    ).data,
  })
  const createCollection = useMutation({
    mutationFn: async (name: string) => (
      await api.post<ResearchCollection>('/legal-evidence/collections', { name })
    ).data,
    onSuccess: async (collection) => {
      setCollectionName('')
      setCollectionId(collection.id)
      await queryClient.invalidateQueries({ queryKey: ['legal-evidence', 'collections'] })
    },
  })
  const savePassage = useMutation({
    mutationFn: async ({ collection, finding }: { collection: string; finding: EvidenceFinding }) => (
      await api.post<SavedPassage>(`/legal-evidence/collections/${collection}/passages`, {
        document_id: finding.document_id,
        paragraph_number: finding.paragraph_number,
      })
    ).data,
    onSuccess: async (_, variables) => {
      setSaved((current) => ({
        ...current,
        [`${variables.collection}:${variables.finding.document_id}:${variables.finding.paragraph_number}`]: true,
      }))
      await queryClient.invalidateQueries({ queryKey: ['legal-evidence', 'collections'] })
    },
  })

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    search.mutate(query.trim())
  }

  function submitCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    createCollection.mutate(collectionName.trim())
  }

  const selectedCollection = collections.data?.find((collection) => collection.id === collectionId)

  return (
    <div>
      <PageHeader
        eyebrow="Legal intelligence"
        title="Legal Evidence Retrieval"
        description="Search your uploaded judgments for traceable passages that support, qualify, or challenge a legal proposition."
      />
      <Notice kind="info">
        Search is limited to your uploaded, text-extracted judgments. BM25 scores rank lexical matches; they are not
        legal-confidence scores. Verify each passage and its context in the original source.
      </Notice>

      <section className="surface evidence-search-panel">
        <form onSubmit={submitSearch}>
          <label className="field" htmlFor="evidence-query">Legal proposition or issue</label>
          <textarea
            id="evidence-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Describe the legal issue or proposition to search for"
            rows={3}
            maxLength={500}
          />
          <div className="evidence-search-footer">
            <span>Local judgment search · up to 20 passages</span>
            <Button type="submit" disabled={search.isPending || query.trim().length < 3}>
              {search.isPending ? 'Searching judgments…' : 'Search evidence'}
            </Button>
          </div>
        </form>
      </section>

      {search.isError && (
        <Notice kind="error">Evidence search could not be completed. Confirm Gemini is configured and try again.</Notice>
      )}
      {createCollection.isError && (
        <Notice kind="error">
          {axios.isAxiosError(createCollection.error) && createCollection.error.response?.status === 409
            ? 'A collection with that name already exists.'
            : 'The research collection could not be created. Please try again.'}
        </Notice>
      )}
      {savePassage.isError && <Notice kind="error">{saveFailureMessage(savePassage.error)}</Notice>}
      {collections.isError && <Notice kind="error">Research collections could not be loaded. Please try again.</Notice>}

      {search.data && (
        <section className="evidence-results" aria-live="polite">
          <div className="evidence-results-heading">
            <div><span className="eyebrow">Search results</span><h2>Passages for “{search.data.query}”</h2></div>
            <span>{search.data.results.length} results · BM25 lexical ranking</span>
          </div>
          {search.data.results.length === 0 ? (
            <div className="surface"><EmptyState icon="search" title="No matching passages" description="Try different legal terms or upload another judgment." /></div>
          ) : (
            search.data.results.map((finding) => {
              const savedKey = `${collectionId}:${finding.document_id}:${finding.paragraph_number}`
              const alreadySaved = Boolean(saved[savedKey] || selectedCollection?.passages.some(
                (passage) => passage.document_id === finding.document_id && passage.paragraph_number === finding.paragraph_number,
              ))
              return (
                <article className="surface evidence-result" key={`${finding.document_id}-${finding.paragraph_number}`}>
                  <div className="evidence-result-heading">
                    <div>
                      <span className={`evidence-stance evidence-${finding.stance}`}>{finding.stance}</span>
                      <span className="evidence-relevance">{finding.relevance} relevance · {finding.confidence} confidence</span>
                    </div>
                    <span className="evidence-score">BM25 {finding.bm25_score.toFixed(3)}</span>
                  </div>
                  <h3>{finding.case_title || finding.document_title}</h3>
                  <p className="evidence-citation">
                    {[finding.citation, finding.court, finding.decision_date, finding.document_title].filter(Boolean).join(' · ')}
                  </p>
                  {finding.context_before && <p className="evidence-context"><span>Previous paragraph</span>{finding.context_before}</p>}
                  <p className="evidence-excerpt">{finding.text}</p>
                  {finding.context_after && <p className="evidence-context"><span>Next paragraph</span>{finding.context_after}</p>}
                  <p className="evidence-explanation">{finding.explanation}</p>
                  <div className="evidence-result-footer">
                    <Link to={finding.source_url}>Open extracted source paragraph {finding.paragraph_number} · page {finding.page_number}</Link>
                    <Button
                      variant="secondary"
                      disabled={!collectionId || savePassage.isPending || alreadySaved}
                      onClick={() => savePassage.mutate({ collection: collectionId, finding })}
                    >
                      {alreadySaved ? 'Saved' : 'Save passage'}
                    </Button>
                  </div>
                </article>
              )
            })
          )}
        </section>
      )}

      <section className="surface evidence-collections">
        <div className="evidence-collections-heading">
          <div><span className="eyebrow">Research library</span><h2>Saved passage collections</h2></div>
        </div>
        <form className="evidence-collection-create" onSubmit={submitCollection}>
          <label className="field" htmlFor="collection-name">Create a collection</label>
          <div>
            <input
              id="collection-name"
              value={collectionName}
              onChange={(event) => setCollectionName(event.target.value)}
              placeholder="e.g. Contract interpretation"
              maxLength={120}
            />
            <Button type="submit" disabled={!collectionName.trim() || createCollection.isPending}>
              {createCollection.isPending ? 'Creating…' : 'Create collection'}
            </Button>
          </div>
        </form>

        {collections.data && collections.data.length > 0 && (
          <>
            <label className="field" htmlFor="evidence-collection">Collection</label>
            <select
              id="evidence-collection"
              className="evidence-collection-select"
              value={collectionId}
              onChange={(event) => setCollectionId(event.target.value)}
            >
              {collections.data.map((collection) => (
                <option key={collection.id} value={collection.id}>{collection.name}</option>
              ))}
            </select>
            {selectedCollection?.passages.length ? (
              <div className="evidence-saved-list">
                {selectedCollection.passages.map((passage) => (
                  <article className="evidence-saved-passage" key={passage.id}>
                    <div><strong>{passage.case_title || passage.document_title}</strong><small>{passage.citation || passage.document_title} · P{passage.paragraph_number} · page {passage.page_number}</small></div>
                    <p>{passage.text}</p>
                    <Link to={`/documents/${passage.document_id}/paragraphs/${passage.paragraph_number}`}>Open source passage</Link>
                  </article>
                ))}
              </div>
            ) : (
              <p className="evidence-collection-empty">No passages saved in this collection yet.</p>
            )}
          </>
        )}
        {collections.data?.length === 0 && <p className="evidence-collection-empty">Create a collection to save passages for later research.</p>}
      </section>
    </div>
  )
}
