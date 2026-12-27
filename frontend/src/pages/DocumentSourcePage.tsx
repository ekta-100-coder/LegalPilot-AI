import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { Notice, PageHeader } from '../components/ui'

type Paragraph = {
  paragraph_number: number
  page_number: number
  text: string
}

type Document = {
  id: string
  original_filename: string
}

export default function DocumentSourcePage() {
  const { documentId = '', paragraphNumber = '' } = useParams()
  const paragraph = useQuery({
    queryKey: ['document-paragraph', documentId, paragraphNumber],
    queryFn: async () => (await api.get<Paragraph>(`/documents/${documentId}/paragraphs/${paragraphNumber}`)).data,
    enabled: Boolean(documentId && paragraphNumber),
    retry: false,
  })
  const document = useQuery({
    queryKey: ['document', documentId],
    queryFn: async () => (await api.get<Document>(`/documents/${documentId}`)).data,
    enabled: Boolean(documentId),
    retry: false,
  })

  return (
    <div>
      <PageHeader
        eyebrow="Verified source"
        title="Judgment paragraph"
        description="This text was extracted from the uploaded PDF. Check the original PDF for layout and surrounding context."
      />
      {(paragraph.isError || document.isError) && (
        <Notice kind="error">The source paragraph could not be loaded. It may have been removed or is not accessible.</Notice>
      )}
      {paragraph.isPending || document.isPending ? (
        <p role="status">Loading the source paragraph…</p>
      ) : paragraph.data && document.data ? (
        <article className="surface source-paragraph-card">
          <div><span>{document.data.original_filename}</span><strong>Extracted paragraph {paragraph.data.paragraph_number} · page {paragraph.data.page_number}</strong></div>
          <p>{paragraph.data.text}</p>
          <Link className="button button-secondary" to="/legal-evidence">Back to evidence search</Link>
        </article>
      ) : null}
    </div>
  )
}
