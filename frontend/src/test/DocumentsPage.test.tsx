import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DocumentsPage from '../pages/DocumentsPage'

const { get, post, deleteDocument } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  deleteDocument: vi.fn(),
}))

vi.mock('../api', () => ({
  api: { get, post, delete: deleteDocument },
}))

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter><DocumentsPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DocumentsPage', () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: [] })
    post.mockReset()
    deleteDocument.mockReset()
  })

  afterEach(cleanup)

  it('explains the empty library and offers a PDF upload', async () => {
    renderPage()

    expect(await screen.findByText('Your library is empty')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Choose a PDF/i })).toBeInTheDocument()
  })

  it('rejects non-PDF files without reporting an upload success', async () => {
    renderPage()
    const file = new File(['not a pdf'], 'notes.txt', { type: 'text/plain' })

    fireEvent.change(screen.getByLabelText('Choose a PDF to upload'), { target: { files: [file] } })

    expect(await screen.findByRole('alert')).toHaveTextContent(/Only PDF documents are supported/)
    expect(post).not.toHaveBeenCalled()
    expect(screen.queryByText(/uploaded successfully/i)).not.toBeInTheDocument()
  })

  it('submits a PDF to the existing upload endpoint and shows the returned result', async () => {
    post.mockResolvedValue({
      data: {
        id: 'document-1',
        original_filename: 'judgment.pdf',
        mime_type: 'application/pdf',
        file_size: 12,
        status: 'completed',
        created_at: '2026-12-19T10:00:00Z',
        updated_at: '2026-12-19T10:00:00Z',
      },
    })
    renderPage()
    const file = new File(['%PDF-1.7'], 'judgment.pdf', { type: 'application/pdf' })

    fireEvent.change(screen.getByLabelText('Choose a PDF to upload'), { target: { files: [file] } })

    expect(await screen.findByText('judgment.pdf was uploaded successfully.')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/documents', expect.any(FormData), expect.objectContaining({ onUploadProgress: expect.any(Function) }))
  })

  it('loads document metadata in the details dialog without suggesting PDF preview support', async () => {
    const document = {
      id: 'document-1',
      original_filename: 'judgment.pdf',
      mime_type: 'application/pdf',
      file_size: 2048,
      status: 'completed',
      created_at: '2026-12-19T10:00:00Z',
      updated_at: '2026-12-19T10:00:00Z',
    }
    get.mockImplementation(async (path: string) => ({ data: path === '/documents' ? [document] : document }))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Details' }))

    expect(await screen.findByText('PDF preview unavailable')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('The document API currently provides metadata only.')
    expect(get).toHaveBeenCalledWith('/documents/document-1')
  })
})
