import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CaseComparisonPage from '../pages/CaseComparisonPage'

const { get, post } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('../api', () => ({
  api: { get, post },
}))

const documents = [
  { id: 'case-a', original_filename: 'case-a.pdf', status: 'completed' },
  { id: 'case-b', original_filename: 'case-b.pdf', status: 'completed' },
]

const summary = {
  id: 'comparison-1',
  case_a: { id: 'case-a', title: 'case-a.pdf' },
  case_b: { id: 'case-b', title: 'case-b.pdf' },
  created_at: '2026-01-10T10:00:00Z',
  similarity_count: 1,
  difference_count: 1,
}

const comparison = {
  ...summary,
  model_name: 'test-model',
  result: {
    similarities: [{
      area: 'facts',
      observation: 'Both judgments address an appeal.',
      case_a_paragraphs: [1],
      case_b_paragraphs: [2],
      confidence: 'medium',
    }],
    differences: [{
      area: 'outcomes',
      observation: 'The outcomes differ in the supplied judgments.',
      case_a_paragraphs: [2],
      case_b_paragraphs: [1],
      confidence: 'low',
    }],
  },
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><CaseComparisonPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('CaseComparisonPage', () => {
  beforeEach(() => {
    get.mockReset().mockImplementation(async (path: string) => {
      if (path === '/documents') return { data: documents }
      if (path === '/case-comparisons') return { data: [summary] }
      if (path === '/case-comparisons/comparison-1') return { data: comparison }
      throw new Error(`Unexpected request: ${path}`)
    })
    post.mockReset().mockResolvedValue({ data: comparison })
  })

  afterEach(cleanup)

  it('compares analyzed judgments, shows findings, and links both source passages', async () => {
    renderPage()
    const compareButton = await screen.findByRole('button', { name: 'Compare judgments' })
    await waitFor(() => expect(compareButton).toBeEnabled())
    fireEvent.click(compareButton)

    expect(await screen.findByText('Both judgments address an appeal.')).toBeInTheDocument()
    expect(screen.getByText('The outcomes differ in the supplied judgments.')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/case-comparisons', { document_ids: ['case-a', 'case-b'] })
    expect(screen.getByRole('link', { name: 'case-a.pdf, extracted paragraph 1' })).toHaveAttribute(
      'href',
      '/documents/case-a/paragraphs/1',
    )
    expect(screen.getByRole('link', { name: 'case-b.pdf, extracted paragraph 2' })).toHaveAttribute(
      'href',
      '/documents/case-b/paragraphs/2',
    )
  })

  it('does not expose internal backend errors to the user', async () => {
    post.mockRejectedValue(Object.assign(new Error('internal model details'), {
      isAxiosError: true,
      response: { status: 503 },
    }))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Compare judgments' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('AI comparison is temporarily unavailable.')
    expect(alert).not.toHaveTextContent('internal model details')
  })
})
