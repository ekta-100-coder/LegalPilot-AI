import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from google.genai.errors import APIError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.judgment_understanding import GeminiJudgmentAnalyzer, JudgmentAnalysisError
from app.models import Document, DocumentParagraph, JudgmentAnalysis, User
from app.schemas import DocumentParagraphResponse, JudgmentAnalysisResponse, JudgmentUnderstanding
from app.security import get_current_user

router = APIRouter(prefix="/documents", tags=["judgment understanding"])
logger = logging.getLogger(__name__)


def get_judgment_analyzer() -> GeminiJudgmentAnalyzer:
    try:
        return GeminiJudgmentAnalyzer()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Judgment analysis is not configured") from exc


async def get_owned_document(
    document_id: UUID,
    current_user: User,
    db: AsyncSession,
) -> Document:
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.owner_id == current_user.id)
    )
    document = result.scalar_one_or_none()
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return document


async def analysis_response(
    analysis: JudgmentAnalysis,
    db: AsyncSession,
) -> JudgmentAnalysisResponse:
    result = JudgmentUnderstanding.model_validate(analysis.result_json)
    paragraph_numbers = {
        number
        for field_name in JudgmentUnderstanding.model_fields
        for finding in (
            getattr(result, field_name)
            if isinstance(getattr(result, field_name), list)
            else [getattr(result, field_name)]
        )
        if finding is not None
        for number in finding.evidence_paragraphs
    }
    paragraphs_result = await db.execute(
        select(DocumentParagraph)
        .where(
            DocumentParagraph.document_id == analysis.document_id,
            DocumentParagraph.paragraph_number.in_(paragraph_numbers),
        )
        .order_by(DocumentParagraph.paragraph_number)
    )
    source_paragraphs = [
        DocumentParagraphResponse.model_validate(paragraph)
        for paragraph in paragraphs_result.scalars().all()
    ]
    if {paragraph.paragraph_number for paragraph in source_paragraphs} != paragraph_numbers:
        raise HTTPException(status_code=500, detail="Stored judgment analysis is unavailable")
    return JudgmentAnalysisResponse(
        id=analysis.id,
        document_id=analysis.document_id,
        model_name=analysis.model_name,
        result=result,
        source_paragraphs=source_paragraphs,
        created_at=analysis.created_at,
        updated_at=analysis.updated_at,
    )


@router.get("/{document_id}/understanding", response_model=JudgmentAnalysisResponse)
async def get_judgment_understanding(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_owned_document(document_id, current_user, db)
    result = await db.execute(
        select(JudgmentAnalysis).where(JudgmentAnalysis.document_id == document_id)
    )
    analysis = result.scalar_one_or_none()
    if analysis is None:
        raise HTTPException(status_code=404, detail="Judgment analysis not found")
    return await analysis_response(analysis, db)


@router.post("/{document_id}/understanding", response_model=JudgmentAnalysisResponse)
async def create_judgment_understanding(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    analyzer: GeminiJudgmentAnalyzer = Depends(get_judgment_analyzer),
):
    document = await get_owned_document(document_id, current_user, db)
    paragraphs_result = await db.execute(
        select(DocumentParagraph)
        .where(DocumentParagraph.document_id == document_id)
        .order_by(DocumentParagraph.paragraph_number)
    )
    paragraphs = paragraphs_result.scalars().all()
    if not paragraphs:
        raise HTTPException(
            status_code=409,
            detail="This document has no paragraph references. Upload it again before analysis.",
        )
    await db.commit()

    try:
        result = await asyncio.to_thread(
            analyzer.analyze,
            document.original_filename,
            paragraphs,
        )
    except (APIError, JudgmentAnalysisError, RuntimeError) as exc:
        logger.error(
            "Judgment understanding failed",
            extra={
                "event": "judgment_understanding_failed",
                "document_id": str(document_id),
                "error_type": type(exc).__name__,
            },
        )
        raise HTTPException(
            status_code=503,
            detail="Judgment analysis could not be completed. Please try again later.",
        ) from exc

    result_data = result.model_dump(mode="json")
    query = await db.execute(
        select(JudgmentAnalysis).where(JudgmentAnalysis.document_id == document_id)
    )
    analysis = query.scalar_one_or_none()
    if analysis is None:
        analysis = JudgmentAnalysis(
            document_id=document_id,
            model_name=analyzer.model_name,
            result_json=result_data,
        )
        db.add(analysis)
    else:
        analysis.model_name = analyzer.model_name
        analysis.result_json = result_data
    await db.commit()
    await db.refresh(analysis)
    return await analysis_response(analysis, db)
