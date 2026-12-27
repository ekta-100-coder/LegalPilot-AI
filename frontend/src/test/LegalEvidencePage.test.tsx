import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LegalEvidencePage from '../pages/LegalEvidencePage'

const { get, post } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('../api', () => ({
  api: { get, post },
}))

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><LegalEvidencePage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('LegalEvidencePage', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: [] })
    post.mockReset()
  })

  afterEach(cleanup)

  it('searches local judgment evidence and saves a source paragraph to a collection', async () => {
    const finding = {
      document_id: 'document-1',
      document_title: 'judgment.pdf',
      case_title: 'Sample v. State',
      citation: '2025 Sample 10',
      court: 'High Court',
      decision_date: '2025-02-10',
      paragraph_number: 4,
      page_number: 2,
      text: 'The court considered whether the appeal was filed in time.',
      context_before: 'The appeal was filed.',
      context_after: 'The court dismissed the appeal.',
      bm25_score: 1.235,
      stance: 'supporting',
      relevance: 'direct',
      explanation: 'The passage addresses the identified issue.',
      confidence: 'medium',
      source_url: '/documents/document-1/paragraphs/4',
    }
    get.mockResolvedValue({ data: [] })
    post.mockImplementation(async (path: string) => {
      if (path === '/legal-evidence/search') {
        return { data: { query: 'appeal in time', scoring_method: 'BM25', results: [finding] } }
      }
      if (path === '/legal-evidence/collections') {
        return { data: { id: 'collection-1', name: 'Appeal research', passages: [] } }
      }
      if (path === '/legal-evidence/collections/collection-1/passages') {
        return { data: { id: 'saved-1', ...finding, note: null } }
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    get.mockImplementation(async (path: string) => {
      if (path === '/legal-evidence/collections') {
        const saved = post.mock.calls.some(([url]) => url === '/legal-evidence/collections/collection-1/passages')
        return {
          data: [{
            id: 'collection-1',
            name: 'Appeal research',
            passages: saved ? [{ id: 'saved-1', ...finding, note: null }] : [],
          }],
        }
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    renderPage()

    fireEvent.change(screen.getByLabelText('Legal proposition or issue'), { target: { value: 'appeal in time' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search evidence' }))

    expect(await screen.findByRole('heading', { name: 'Sample v. State' })).toBeInTheDocument()
    expect(screen.getByText('BM25 1.235')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open extracted source paragraph 4/ })).toHaveAttribute(
      'href',
      '/documents/document-1/paragraphs/4',
    )
    expect(screen.getByText('The appeal was filed.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Create a collection'), { target: { value: 'Appeal research' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }))
    await screen.findByRole('option', { name: 'Appeal research' })
    const saveButton = screen.getByRole('button', { name: 'Save passage' })
    await waitFor(() => expect(saveButton).toBeEnabled())
    fireEvent.click(saveButton)

    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled()
    expect(screen.getAllByText('The court considered whether the appeal was filed in time.')).toHaveLength(2)
    expect(post).toHaveBeenCalledWith(
      '/legal-evidence/collections/collection-1/passages',
      { document_id: 'document-1', paragraph_number: 4 },
    )
  })

  it('shows a safe message if evidence search fails', async () => {
    post.mockRejectedValue(new Error('internal provider details'))
    renderPage()
    fireEvent.change(screen.getByLabelText('Legal proposition or issue'), { target: { value: 'appeal' } })
    fireEvent.click(screen.getByRole('button', { name: 'Search evidence' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Evidence search could not be completed.')
    expect(alert).not.toHaveTextContent('internal provider details')
  })
})
