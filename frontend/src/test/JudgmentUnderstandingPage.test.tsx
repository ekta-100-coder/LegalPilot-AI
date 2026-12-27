import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JudgmentUnderstandingPage from '../pages/JudgmentUnderstandingPage'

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
      <MemoryRouter><JudgmentUnderstandingPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('JudgmentUnderstandingPage', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  afterEach(cleanup)

  it('directs the user to upload a judgment when no documents are ready', async () => {
    get.mockResolvedValue({ data: [] })
    renderPage()

    expect(await screen.findByText('No processed judgments yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to document library' })).toHaveAttribute('href', '/documents')
  })

  it('analyzes a ready judgment and displays source-grounded results', async () => {
    const analysis = {
      id: 'analysis-1',
      document_id: 'document-1',
      model_name: 'test-model',
      result: {
        case_title: { text: 'Test judgment', evidence_paragraphs: [1], confidence: 'high' },
        citation: null,
        court: null,
        decision_date: null,
        facts: [{ text: 'The claimant filed an appeal.', evidence_paragraphs: [1], confidence: 'high' }],
        issues: [],
        party_arguments: [],
        statutes: [],
        reasoning: [],
        final_decision: null,
        legal_principles: [],
        important_paragraphs: [],
        concise_summary: { text: 'The appeal was filed.', evidence_paragraphs: [1], confidence: 'high' },
        standard_summary: { text: 'A standard summary.', evidence_paragraphs: [1], confidence: 'medium' },
        detailed_summary: { text: 'A detailed summary.', evidence_paragraphs: [1], confidence: 'medium' },
      },
      source_paragraphs: [{ paragraph_number: 1, page_number: 1, text: 'The claimant filed an appeal.' }],
      created_at: '2026-12-19T10:00:00Z',
      updated_at: '2026-12-19T10:00:00Z',
    }
    get.mockImplementation(async (path: string) => {
      if (path === '/documents') return { data: [{ id: 'document-1', original_filename: 'judgment.pdf', status: 'completed' }] }
      const error = Object.assign(new Error('Not found'), { isAxiosError: true, response: { status: 404 } })
      throw error
    })
    post.mockResolvedValue({ data: analysis })
    renderPage()

    await screen.findByRole('button', { name: 'Analyze judgment' })
    const analyzeButton = screen.getByRole('button', { name: 'Analyze judgment' })
    await waitFor(() => expect(analyzeButton).toBeEnabled())
    fireEvent.click(analyzeButton)
    await waitFor(() => expect(post).toHaveBeenCalledWith('/documents/document-1/understanding'))
    expect(await screen.findByRole('heading', { name: 'Test judgment' })).toBeInTheDocument()
    expect(screen.getAllByText('The claimant filed an appeal.')).toHaveLength(2)
    expect(screen.getByText(/Paragraph numbers below are extraction references/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'P1 · page 1' })[0]).toHaveAttribute('href', '#source-p1')
  })
})
