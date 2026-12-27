from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.config import get_settings
from app.database import get_db
from app.models import Document, DocumentParagraph, DocumentProcessingRecord, DocumentStatus, User
from app.pdf_service import extract_pdf_paragraphs, extract_pdf_text
from app.schemas import DocumentParagraphResponse, DocumentResponse
from app.security import get_current_user
from app.storage import LocalStorage

router = APIRouter(prefix="/documents", tags=["documents"])


def storage() -> LocalStorage:
    return LocalStorage(get_settings().upload_directory)


@router.get("", response_model=list[DocumentResponse])
async def list_documents(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Document).where(Document.owner_id == current_user.id).order_by(Document.created_at.desc())
    )
    return result.scalars().all()


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    content = await file.read(settings.max_upload_size + 1)
    if len(content) > settings.max_upload_size:
        raise HTTPException(status_code=413, detail="Document exceeds the maximum upload size")
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if file.content_type != "application/pdf" or not content.startswith(b"%PDF"):
        raise HTTPException(status_code=415, detail="Only PDF documents are supported")

    storage_key = storage().save(current_user.id, file.filename or "document.pdf", content)
    document = Document(
        owner_id=current_user.id,
        original_filename=LocalStorage.safe_filename(file.filename or "document.pdf"),
        storage_key=storage_key,
        mime_type="application/pdf",
        file_size=len(content),
        status=DocumentStatus.processing,
    )
    db.add(document)
    await db.flush()
    record = DocumentProcessingRecord(document_id=document.id, status=DocumentStatus.processing)
    db.add(record)
    await db.flush()
    try:
        text, page_count = extract_pdf_text(content)
        paragraphs = extract_pdf_paragraphs(content)
        document.status = DocumentStatus.completed
        document.extracted_text = text
        record.status = DocumentStatus.completed
        record.extracted_page_count = page_count
        db.add_all(
            [
                DocumentParagraph(
                    document_id=document.id,
                    paragraph_number=paragraph.paragraph_number,
                    page_number=paragraph.page_number,
                    text=paragraph.text,
                )
                for paragraph in paragraphs
            ]
        )
    except Exception as exc:
        document.status = DocumentStatus.failed
        record.status = DocumentStatus.failed
        record.error_code = str(exc.args[0]) if exc.args else "PDF_EXTRACTION_FAILED"
    await db.commit()
    await db.refresh(document)
    return document


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.owner_id == current_user.id)
    )
    document = result.scalar_one_or_none()
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return document


@router.get(
    "/{document_id}/paragraphs/{paragraph_number}",
    response_model=DocumentParagraphResponse,
)
async def get_document_paragraph(
    document_id: UUID,
    paragraph_number: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(DocumentParagraph)
        .join(Document, DocumentParagraph.document_id == Document.id)
        .where(
            Document.id == document_id,
            Document.owner_id == current_user.id,
            DocumentParagraph.paragraph_number == paragraph_number,
        )
    )
    paragraph = result.scalar_one_or_none()
    if paragraph is None:
        raise HTTPException(status_code=404, detail="Source paragraph not found")
    return paragraph


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.owner_id == current_user.id)
    )
    document = result.scalar_one_or_none()
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    storage().delete(document.storage_key)
    await db.delete(document)
    await db.commit()
