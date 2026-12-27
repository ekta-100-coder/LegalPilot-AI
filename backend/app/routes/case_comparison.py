import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from google.genai.errors import APIError
from httpx import HTTPError
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.case_comparison import (
    CaseComparisonError,
    ComparisonSource,
    GeminiCaseComparisonAnalyzer,
)
from app.database import get_db
from app.models import (
    CaseComparisonRecord,
    Document,
    DocumentParagraph,
    DocumentStatus,
    JudgmentAnalysis,
    User,
)
from app.schemas import (
    CaseComparisonAnalysis,
    CaseComparisonDocument,
    CaseComparisonRequest,
    CaseComparisonResponse,
    CaseComparisonSummary,
    GroundedFinding,
    JudgmentUnderstanding,
)
from app.security import get_current_user

router = APIRouter(prefix="/case-comparisons", tags=["case comparison"])
logger = logging.getLogger(__name__)
MAX_INDEX_FINDINGS = 6
MAX_INDEX_TEXT_LENGTH = 800


def get_case_comparison_analyzer() -> GeminiCaseComparisonAnalyzer:
    try:
        return GeminiCaseComparisonAnalyzer()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Case comparison is not configured") from exc


def _response(
    record: CaseComparisonRecord,
    case_a: Document,
    case_b: Document,
) -> CaseComparisonResponse:
    result = CaseComparisonAnalysis.model_validate(record.result_json)
    return CaseComparisonResponse(
        id=record.id,
        case_a=CaseComparisonDocument(id=case_a.id, title=case_a.original_filename),
        case_b=CaseComparisonDocument(id=case_b.id, title=case_b.original_filename),
        created_at=record.created_at,
        similarity_count=len(result.similarities),
        difference_count=len(result.differences),
        model_name=record.model_name,
        result=result,
    )


def _finding_index(finding: GroundedFinding | None) -> dict[str, object] | None:
    if finding is None:
        return None
    return {
        "text": finding.text[:MAX_INDEX_TEXT_LENGTH],
        "source_paragraphs": finding.evidence_paragraphs[:8],
        "confidence": finding.confidence,
    }


def _comparison_index(understanding: JudgmentUnderstanding) -> dict[str, object]:
    index: dict[str, object] = {}
    for field_name in ("case_title", "citation", "court", "decision_date"):
        finding = getattr(understanding, field_name)
        index[field_name] = _finding_index(finding)
    for field_name in (
        "facts",
        "issues",
        "party_arguments",
        "statutes",
        "reasoning",
        "legal_principles",
    ):
        index[field_name] = [
            _finding_index(finding)
            for finding in getattr(understanding, field_name)[:MAX_INDEX_FINDINGS]
        ]
    for field_name in ("final_decision", "concise_summary", "standard_summary"):
        index[field_name] = _finding_index(getattr(understanding, field_name))
    return index


async def _owned_comparison(
    comparison_id: UUID,
    user_id: UUID,
    db: AsyncSession,
) -> tuple[CaseComparisonRecord, Document, Document]:
    case_a = aliased(Document)
    case_b = aliased(Document)
    result = await db.execute(
        select(CaseComparisonRecord, case_a, case_b)
        .join(case_a, CaseComparisonRecord.case_a_document_id == case_a.id)
        .join(case_b, CaseComparisonRecord.case_b_document_id == case_b.id)
        .where(
            CaseComparisonRecord.id == comparison_id,
            CaseComparisonRecord.owner_id == user_id,
        )
    )
    row = result.one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Case comparison not found")
    return row


@router.get("", response_model=list[CaseComparisonSummary])
async def list_case_comparisons(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    case_a = aliased(Document)
    case_b = aliased(Document)
    result = await db.execute(
        select(CaseComparisonRecord, case_a, case_b)
        .join(case_a, CaseComparisonRecord.case_a_document_id == case_a.id)
        .join(case_b, CaseComparisonRecord.case_b_document_id == case_b.id)
        .where(CaseComparisonRecord.owner_id == current_user.id)
        .order_by(CaseComparisonRecord.created_at.desc())
    )
    return [
        CaseComparisonSummary(
            id=record.id,
            case_a=CaseComparisonDocument(id=case_a.id, title=case_a.original_filename),
            case_b=CaseComparisonDocument(id=case_b.id, title=case_b.original_filename),
            created_at=record.created_at,
            similarity_count=len(record.result_json.get("similarities", [])),
            difference_count=len(record.result_json.get("differences", [])),
        )
        for record, case_a, case_b in result.all()
    ]


@router.get("/{comparison_id}", response_model=CaseComparisonResponse)
async def get_case_comparison(
    comparison_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    record, case_a, case_b = await _owned_comparison(comparison_id, current_user.id, db)
    return _response(record, case_a, case_b)


@router.post("", response_model=CaseComparisonResponse, status_code=status.HTTP_201_CREATED)
async def create_case_comparison(
    request: CaseComparisonRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    analyzer: GeminiCaseComparisonAnalyzer = Depends(get_case_comparison_analyzer),
):
    documents_result = await db.execute(
        select(Document).where(
            Document.id.in_(request.document_ids),
            Document.owner_id == current_user.id,
        )
    )
    documents = {document.id: document for document in documents_result.scalars().all()}
    if set(documents) != set(request.document_ids):
        raise HTTPException(status_code=404, detail="One or more judgments were not found")
    case_a, case_b = (documents[document_id] for document_id in request.document_ids)
    if any(document.status != DocumentStatus.completed for document in (case_a, case_b)):
        raise HTTPException(status_code=409, detail="Both judgments must finish document processing")

    analyses_result = await db.execute(
        select(JudgmentAnalysis).where(
            JudgmentAnalysis.document_id.in_(request.document_ids)
        )
    )
    analyses = {analysis.document_id: analysis for analysis in analyses_result.scalars().all()}
    if set(analyses) != set(request.document_ids):
        raise HTTPException(
            status_code=409,
            detail="Run Judgment Understanding on both judgments before comparing them",
        )

    paragraphs_result = await db.execute(
        select(DocumentParagraph)
        .where(DocumentParagraph.document_id.in_(request.document_ids))
        .order_by(DocumentParagraph.document_id, DocumentParagraph.paragraph_number)
    )
    paragraphs_by_document: dict[UUID, list[DocumentParagraph]] = {
        document_id: [] for document_id in request.document_ids
    }
    for paragraph in paragraphs_result.scalars().all():
        paragraphs_by_document[paragraph.document_id].append(paragraph)
    if any(not paragraphs_by_document[document_id] for document_id in request.document_ids):
        raise HTTPException(
            status_code=409,
            detail="Both judgments need extracted source paragraphs before comparison",
        )

    sources: list[ComparisonSource] = []
    for key, document in zip(("a", "b"), (case_a, case_b)):
        try:
            understanding = JudgmentUnderstanding.model_validate(
                analyses[document.id].result_json
            )
        except ValidationError as exc:
            logger.error(
                "Stored judgment analysis is invalid",
                extra={
                    "event": "case_comparison_source_analysis_invalid",
                    "user_id": str(current_user.id),
                    "document_id": str(document.id),
                },
            )
            raise HTTPException(
                status_code=409,
                detail="Re-run Judgment Understanding on both judgments before comparing them",
            ) from exc
        available_paragraphs = {
            paragraph.paragraph_number for paragraph in paragraphs_by_document[document.id]
        }
        cited_paragraphs = {
            paragraph_number
            for field_name in JudgmentUnderstanding.model_fields
            for finding in (
                getattr(understanding, field_name)
                if isinstance(getattr(understanding, field_name), list)
                else [getattr(understanding, field_name)]
            )
            if finding is not None
            for paragraph_number in finding.evidence_paragraphs
        }
        if not cited_paragraphs.issubset(available_paragraphs):
            raise HTTPException(
                status_code=409,
                detail="Re-run Judgment Understanding on both judgments before comparing them",
            )
        sources.append(
            ComparisonSource(
                case_key=key,
                title=document.original_filename,
                analysis=_comparison_index(understanding),
                paragraphs=paragraphs_by_document[document.id],
            )
        )

    await db.commit()
    try:
        comparison = await asyncio.to_thread(analyzer.compare, sources[0], sources[1])
    except (APIError, CaseComparisonError, HTTPError, RuntimeError, TimeoutError) as exc:
        logger.error(
            "Case comparison failed",
            extra={
                "event": "case_comparison_failed",
                "user_id": str(current_user.id),
                "error_type": type(exc).__name__,
            },
        )
        raise HTTPException(
            status_code=503,
            detail="Case comparison could not be completed. Please try again later.",
        ) from exc

    record = CaseComparisonRecord(
        owner_id=current_user.id,
        case_a_document_id=case_a.id,
        case_b_document_id=case_b.id,
        model_name=analyzer.model_name,
        result_json=comparison.model_dump(mode="json"),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return _response(record, case_a, case_b)
