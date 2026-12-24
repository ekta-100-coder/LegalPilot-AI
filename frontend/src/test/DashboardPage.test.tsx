import { cleanup, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from '../pages/DashboardPage'
import { DocumentStatusChart } from '../components/Charts'

const { get } = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('../api', () => ({ api: { get } }))
vi.mock('../auth', () => ({
  useAuth: () => ({ user: { id: 'user-1', full_name: 'Ekta Sharma', email: 'ekta@example.test', role: 'member' } }),
}))

function renderDashboard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><DashboardPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DashboardPage', () => {
  afterEach(() => {
    cleanup()
    get.mockReset()
  })

  it('uses the authenticated name and actual document API data for dashboard summaries', async () => {
    get.mockResolvedValue({
      data: [{
        id: 'document-1',
        original_filename: 'case-judgment.pdf',
        file_size: 2048,
        status: 'completed',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }],
    })
    renderDashboard()

    expect(screen.getByRole('heading', { name: 'Good to see you, Ekta' })).toBeInTheDocument()
    expect(await screen.findByText('case-judgment.pdf')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Donut chart showing processing status for 1 documents' })).toBeInTheDocument()
    expect(screen.getByText('Saved judgments and research sessions aren\'t available yet. No research activity is being tracked.')).toBeInTheDocument()
  })

  it('renders actual status categories and counts in the reusable status chart', () => {
    render(<DocumentStatusChart documents={[{ status: 'completed', created_at: '' }, { status: 'failed', created_at: '' }, { status: 'completed', created_at: '' }]} />)

    expect(screen.getByRole('img', { name: 'Donut chart showing processing status for 3 documents' })).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getByText('Ready')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getByText('Failed')).toBeInTheDocument()
    expect(within(screen.getByRole('list')).getByText('2')).toBeInTheDocument()
  })
})
