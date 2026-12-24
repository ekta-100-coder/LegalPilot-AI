import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { api } from '../api'
import Icon from '../components/Icons'
import { Button, ConfirmDialog, EmptyState, Notice, PageHeader, StatusBadge, Toast } from '../components/ui'

type Document = {
  id: string
  original_filename: string
  mime_type: string
  file_size: number
  status: string
  created_at: string
  updated_at: string
}

const MAX_FILE_SIZE = 10 * 1024 * 1024

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function uploadError(error: unknown) {
  if (!axios.isAxiosError(error)) return 'The upload could not be completed. Check your connection and try again.'
  const status = error.response?.status
  if (!status) return 'Could not reach the server. Check your connection and try again.'
  if (status === 400) return 'This PDF is empty or could not be read. Choose a valid text-based PDF.'
  if (status === 413) return 'This file is larger than the 10 MB limit. Choose a smaller PDF.'
  if (status === 415) return 'This file could not be verified as a PDF. Choose a valid PDF document.'
  if (status === 401 || status === 403) return 'Your session may have expired. Sign in again to upload documents.'
  if (status >= 500) return 'The document service is temporarily unavailable. Please try again later.'
  return 'The upload could not be completed. Check the file and try again.'
}

export default function DocumentsPage() {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState('all')
  const [validationError, setValidationError] = useState('')
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null)
  const [uploadFailure, setUploadFailure] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSearch(searchParams.get('q') || '')
  }, [searchParams])

  const documents = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await api.get<Document[]>('/documents')).data,
  })
  const selectedDocument = useQuery({
    queryKey: ['documents', selectedId],
    queryFn: async () => (await api.get<Document>(`/documents/${selectedId}`)).data,
    enabled: Boolean(selectedId),
  })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData()
      body.append('file', file)
      const response = await api.post<Document>('/documents', body, {
        onUploadProgress: (event) => {
          if (event.total) setProgress(Math.round((event.loaded * 100) / event.total))
        },
      })
      return response.data
    },
    onSuccess: async (document) => {
      setProgress(null)
      setUploadFailure('')
      setToast(document.status === 'failed'
        ? { kind: 'error', message: `${document.original_filename} was uploaded, but text extraction failed.` }
        : { kind: 'success', message: `${document.original_filename} was uploaded successfully.` })
      await queryClient.invalidateQueries({ queryKey: ['documents'] })
    },
    onError: (error) => {
      setProgress(null)
      setUploadFailure(uploadError(error))
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => api.delete(`/documents/${id}`),
    onSuccess: async () => {
      const deletedName = pendingDelete?.original_filename
      setPendingDelete(null)
      setToast({ kind: 'success', message: `${deletedName || 'Document'} was deleted.` })
      setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: ['documents'] })
    },
  })

  function chooseFile(file?: File) {
    if (!file) return
    setValidationError('')
    setUploadFailure('')
    setToast(null)
    if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      setValidationError('Only PDF documents are supported. Choose a file ending in .pdf.')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setValidationError('This file is larger than the 10 MB limit. Choose a smaller PDF.')
      return
    }
    if (file.size === 0) {
      setValidationError('This file is empty. Choose a valid PDF document.')
      return
    }
    upload.mutate(file)
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0])
    event.target.value = ''
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    chooseFile(event.dataTransfer.files[0])
  }

  const visibleDocuments = useMemo(() => (documents.data || []).filter((document) => {
    const matchesSearch = document.original_filename.toLowerCase().includes(search.trim().toLowerCase())
    return matchesSearch && (statusFilter === 'all' || document.status === statusFilter)
  }), [documents.data, search, statusFilter])

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Document library"
        description="A secure, organized home for the judgments you're working with."
        actions={<Button onClick={() => fileInput.current?.click()} disabled={upload.isPending}><Icon name="upload" size={17} />Upload PDF</Button>}
      />

      <section
        className={`upload-dropzone${dragging ? ' is-dragging' : ''}${upload.isPending ? ' is-uploading' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false) }}
        onDrop={onDrop}
      >
        <input ref={fileInput} className="visually-hidden" type="file" accept="application/pdf,.pdf" onChange={onFileChange} aria-label="Choose a PDF to upload" />
        <span className="dropzone-icon"><Icon name="upload" size={22} /></span>
        <div className="dropzone-copy"><strong>{upload.isPending ? 'Uploading and processing your PDF…' : 'Add a judgment to your library'}</strong><p>Drag and drop a file here, or <button type="button" className="inline-button" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>browse files</button></p><small>PDF only · Maximum file size 10 MB</small></div>
        {upload.isPending && progress !== null && <div className="upload-progress" role="progressbar" aria-label="Upload progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>}
      </section>
      {validationError && <Notice kind="error">{validationError}</Notice>}
      {uploadFailure && <Notice kind="error">{uploadFailure}</Notice>}
      {remove.isError && <Notice kind="error">Document could not be deleted. Please try again.</Notice>}
      {selectedDocument.isError && <Notice kind="error">Document details could not be loaded. Please try again.</Notice>}

      <section className="library-section">
        <div className="library-toolbar">
          <div className="library-heading"><div><h2>All documents</h2><p>{documents.data?.length ?? 0} {documents.data?.length === 1 ? 'document' : 'documents'}</p></div></div>
          <div className="library-controls">
            <label className="table-search"><Icon name="search" size={16} /><span className="visually-hidden">Search documents</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search documents" /></label>
            <label className="status-select"><Icon name="filter" size={16} /><span className="visually-hidden">Filter by processing status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="completed">Ready</option><option value="processing">Processing</option><option value="failed">Failed</option><option value="uploaded">Uploaded</option></select></label>
            <div className="view-toggle" role="group" aria-label="Document display">
              <button type="button" aria-label="List view" aria-pressed={viewMode === 'list'} className={viewMode === 'list' ? 'selected' : ''} onClick={() => setViewMode('list')}><Icon name="list" size={16} /></button>
              <button type="button" aria-label="Grid view" aria-pressed={viewMode === 'grid'} className={viewMode === 'grid' ? 'selected' : ''} onClick={() => setViewMode('grid')}><Icon name="overview" size={16} /></button>
            </div>
          </div>
        </div>

        {documents.isPending ? (
          <div className="document-table"><div className="table-loading" aria-label="Loading documents"><span /><span /><span /><span /></div></div>
        ) : documents.isError ? (
          <div className="surface"><EmptyState icon="search" title="Documents couldn't be loaded" description="Check your connection and try again." action={<Button variant="secondary" onClick={() => void documents.refetch()}>Try again</Button>} /></div>
        ) : visibleDocuments.length === 0 ? (
          <div className="surface"><EmptyState icon={search || statusFilter !== 'all' ? 'search' : 'file'} title={search || statusFilter !== 'all' ? 'No matching documents' : 'Your library is empty'} description={search || statusFilter !== 'all' ? 'Try another search or choose a different status filter.' : 'Upload your first judgment to start building your legal workspace.'} action={!search && statusFilter === 'all' ? <Button variant="secondary" onClick={() => fileInput.current?.click()}><Icon name="upload" size={16} />Choose a PDF</Button> : undefined} /></div>
        ) : viewMode === 'grid' ? (
          <div className="document-cards">
            {visibleDocuments.map((document) => (
              <article className="document-card" key={document.id}>
                <div className="document-card-top"><span className="pdf-icon">PDF</span><StatusBadge status={document.status} /></div>
                <strong title={document.original_filename}>{document.original_filename}</strong>
                <p>{formatDate(document.created_at)} <span>·</span> {formatSize(document.file_size)}</p>
                <div className="document-card-actions">
                  <Button variant="secondary" className="button-small" onClick={() => setSelectedId(document.id)}>View details</Button>
                  <Button variant="ghost" className="button-small danger-text" onClick={() => setPendingDelete(document)} disabled={remove.isPending}><Icon name="trash" size={15} /><span className="visually-hidden">Delete {document.original_filename}</span></Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="document-table-wrap">
            <table className="document-table">
              <thead><tr><th>Document</th><th>Uploaded</th><th>Status</th><th>File size</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {visibleDocuments.map((document) => (
                  <tr key={document.id}>
                    <td><div className="document-name"><span className="pdf-icon">PDF</span><span><strong>{document.original_filename}</strong><small>PDF document</small></span></div></td>
                    <td className="date-cell">{formatDate(document.created_at)}</td>
                    <td><StatusBadge status={document.status} /></td>
                    <td className="size-cell">{formatSize(document.file_size)}</td>
                    <td className="row-actions">
                      <Button variant="ghost" className="button-small" onClick={() => setSelectedId(document.id)}>Details</Button>
                      <Button variant="ghost" className="button-small danger-text" onClick={() => setPendingDelete(document)} disabled={remove.isPending}><Icon name="trash" size={15} /><span className="visually-hidden">Delete {document.original_filename}</span></Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedId && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null) }}>
          <section className="details-modal" role="dialog" aria-modal="true" aria-labelledby="document-details-title">
            <div className="modal-heading"><div><span className="eyebrow">Document details</span><h2 id="document-details-title">{selectedDocument.data?.original_filename || 'Loading document…'}</h2></div><button className="icon-button" aria-label="Close document details" onClick={() => setSelectedId(null)}><Icon name="close" /></button></div>
            {selectedDocument.isPending ? <div className="modal-loading">Loading details…</div> : selectedDocument.data && (
              <>
                <dl className="details-list">
                  <div><dt>Processing status</dt><dd><StatusBadge status={selectedDocument.data.status} /></dd></div>
                  <div><dt>Uploaded</dt><dd>{formatDate(selectedDocument.data.created_at)}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatDate(selectedDocument.data.updated_at)}</dd></div>
                  <div><dt>File size</dt><dd>{formatSize(selectedDocument.data.file_size)}</dd></div>
                  <div><dt>File type</dt><dd>{selectedDocument.data.mime_type}</dd></div>
                </dl>
                <div className="pdf-preview-unavailable"><Icon name="file" size={18} /><span><strong>PDF preview unavailable</strong><small>The document API currently provides metadata only.</small></span></div>
              </>
            )}
            <div className="modal-footer"><Button variant="secondary" onClick={() => setSelectedId(null)}>Close</Button></div>
          </section>
        </div>
      )}
      {pendingDelete && <ConfirmDialog title="Delete this document?" description={`“${pendingDelete.original_filename}” will be removed from your library. This action cannot be undone.`} confirmLabel="Delete document" pending={remove.isPending} onCancel={() => setPendingDelete(null)} onConfirm={() => remove.mutate(pendingDelete.id)} />}
      {toast && <Toast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}
    </div>
  )
}
