import asyncio
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from google.genai.errors import APIError
from httpx import HTTPError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.legal_evidence import (
    EvidenceAnalysisError,
    EvidenceCandidate,
    GeminiEvidenceAnalyzer,
    rank_local_paragraphs,
)
from app.models import (
    Document,
    DocumentParagraph,
    DocumentStatus,
    JudgmentAnalysis,
    ResearchCollection,
    SavedPassage,
    User,
)
from app.schemas import (
    LegalEvidenceFindingResponse,
    LegalEvidenceSearchRequest,
    LegalEvidenceSearchResponse,
    ResearchCollectionCreate,
    ResearchCollectionResponse,
    SavePassageRequest,
    SavedPassageResponse,
)
from app.security import get_current_user

router = APIRouter(prefix="/legal-evidence", tags=["legal evidence"])
logger = logging.getLogger(__name__)


def get_evidence_analyzer() -> GeminiEvidenceAnalyzer:
    try:
        return GeminiEvidenceAnalyzer()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail="Legal evidence analysis is not configured") from exc


def _metadata_text(result: dict[str, object] | None, key: str) -> str | None:
    value = result.get(key) if result else None
    if isinstance(value, dict) and isinstance(value.get("text"), str):
        return value["text"]
    return None


async def _owned_collection(
    collection_id: UUID,
    user_id: UUID,
    db: AsyncSession,
) -> ResearchCollection:
    result = await db.execute(
        select(ResearchCollection).where(
            ResearchCollection.id == collection_id,
            ResearchCollection.owner_id == user_id,
        )
    )
    collection = result.scalar_one_or_none()
    if collection is None:
        raise HTTPException(status_code=404, detail="Research collection not found")
    return collection


async def _collection_response(
    collection: ResearchCollection,
    db: AsyncSession,
) -> ResearchCollectionResponse:
    result = await db.execute(
        select(SavedPassage, DocumentParagraph, Document)
        .join(DocumentParagraph, SavedPassage.paragraph_id == DocumentParagraph.id)
        .join(Document, DocumentParagraph.document_id == Document.id)
        .where(SavedPassage.collection_id == collection.id)
        .order_by(SavedPassage.created_at.desc())
    )
    entries = result.all()
    document_ids = {document.id for _, _, document in entries}
    analyses: dict[UUID, dict[str, object]] = {}
    if document_ids:
        analysis_query = await db.execute(
            select(JudgmentAnalysis).where(JudgmentAnalysis.document_id.in_(document_ids))
        )
        analyses = {
            analysis.document_id: analysis.result_json
            for analysis in analysis_query.scalars().all()
        }
    passages = [
        SavedPassageResponse(
            id=saved.id,
            document_id=document.id,
            document_title=document.original_filename,
            case_title=_metadata_text(analyses.get(document.id), "case_title"),
            citation=_metadata_text(analyses.get(document.id), "citation"),
            court=_metadata_text(analyses.get(document.id), "court"),
            decision_date=_metadata_text(analyses.get(document.id), "decision_date"),
            paragraph_number=paragraph.paragraph_number,
            page_number=paragraph.page_number,
            text=paragraph.text,
            note=saved.note,
            created_at=saved.created_at,
        )
        for saved, paragraph, document in entries
    ]
    return ResearchCollectionResponse(
        id=collection.id,
        name=collection.name,
        created_at=collection.created_at,
        passages=passages,
    )


@router.post("/search", response_model=LegalEvidenceSearchResponse)
async def search_legal_evidence(
    request: LegalEvidenceSearchRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    analyzer: GeminiEvidenceAnalyzer = Depends(get_evidence_analyzer),
):
    query = request.query.strip()
    if len(query) < 3:
        raise HTTPException(status_code=422, detail="Search with at least three non-space characters")

    document_ids = set(request.document_ids or [])
    if request.document_ids is not None and len(document_ids) != len(request.document_ids):
        raise HTTPException(status_code=422, detail="Document filters must be unique")
    if document_ids:
        owned_documents = await db.execute(
            select(Document.id).where(
                Document.id.in_(document_ids),
                Document.owner_id == current_user.id,
            )
        )
        if set(owned_documents.scalars().all()) != document_ids:
            raise HTTPException(status_code=404, detail="One or more documents were not found")

    source_query = (
        select(DocumentParagraph, Document)
        .join(Document, DocumentParagraph.document_id == Document.id)
        .where(
            Document.owner_id == current_user.id,
            Document.status == DocumentStatus.completed,
        )
        .order_by(DocumentParagraph.document_id, DocumentParagraph.paragraph_number)
    )
    if document_ids:
        source_query = source_query.where(Document.id.in_(document_ids))
    source_rows = (await db.execute(source_query)).all()
    source_document_ids = {document.id for _, document in source_rows}
    analysis_results: dict[UUID, dict[str, object]] = {}
    if source_document_ids:
        analyses = await db.execute(
            select(JudgmentAnalysis).where(JudgmentAnalysis.document_id.in_(source_document_ids))
        )
        analysis_results = {
            analysis.document_id: analysis.result_json
            for analysis in analyses.scalars().all()
        }

    context: dict[tuple[UUID, int], tuple[str | None, str | None]] = {}
    by_document: dict[UUID, list[DocumentParagraph]] = {}
    for paragraph, document in source_rows:
        by_document.setdefault(document.id, []).append(paragraph)
    for document_id, paragraphs in by_document.items():
        for index, paragraph in enumerate(paragraphs):
            context[(document_id, paragraph.paragraph_number)] = (
                paragraphs[index - 1].text if index > 0 else None,
                paragraphs[index + 1].text if index + 1 < len(paragraphs) else None,
            )
    candidates = []
    for index, (paragraph, document) in enumerate(source_rows, start=1):
        context_before, context_after = context[(document.id, paragraph.paragraph_number)]
        candidates.append(
            EvidenceCandidate(
                candidate_id=index,
                document_id=document.id,
                document_title=document.original_filename,
                case_title=_metadata_text(analysis_results.get(document.id), "case_title"),
                citation=_metadata_text(analysis_results.get(document.id), "citation"),
                court=_metadata_text(analysis_results.get(document.id), "court"),
                decision_date=_metadata_text(analysis_results.get(document.id), "decision_date"),
                paragraph_number=paragraph.paragraph_number,
                page_number=paragraph.page_number,
                text=paragraph.text,
                context_before=context_before,
                context_after=context_after,
            )
        )
    ranked = rank_local_paragraphs(query, candidates, request.top_k)
    if not ranked:
        return LegalEvidenceSearchResponse(query=query, scoring_method="BM25", results=[])
    await db.commit()

    try:
        classifications = await asyncio.to_thread(analyzer.classify, query, ranked)
    except (APIError, EvidenceAnalysisError, HTTPError, RuntimeError, TimeoutError) as exc:
        logger.error(
            "Legal evidence classification failed",
            extra={
                "event": "legal_evidence_classification_failed",
                "user_id": str(current_user.id),
                "error_type": type(exc).__name__,
            },
        )
        raise HTTPException(
            status_code=503,
            detail="Legal evidence could not be classified. Please try again later.",
        ) from exc

    classification_by_id = {item.candidate_id: item for item in classifications}
    results = [
        LegalEvidenceFindingResponse(
            document_id=candidate.document_id,
            document_title=candidate.document_title,
            case_title=candidate.case_title,
            citation=candidate.citation,
            court=candidate.court,
            decision_date=candidate.decision_date,
            paragraph_number=candidate.paragraph_number,
            page_number=candidate.page_number,
            text=candidate.text,
            context_before=candidate.context_before,
            context_after=candidate.context_after,
            bm25_score=candidate.bm25_score,
            stance=classification_by_id[candidate.candidate_id].stance,
            relevance=classification_by_id[candidate.candidate_id].relevance,
            explanation=classification_by_id[candidate.candidate_id].explanation,
            confidence=classification_by_id[candidate.candidate_id].confidence,
            source_url=f"/documents/{candidate.document_id}/paragraphs/{candidate.paragraph_number}",
        )
        for candidate in ranked
    ]
    return LegalEvidenceSearchResponse(query=query, scoring_method="BM25", results=results)


@router.get("/collections", response_model=list[ResearchCollectionResponse])
async def list_research_collections(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ResearchCollection)
        .where(ResearchCollection.owner_id == current_user.id)
        .order_by(ResearchCollection.created_at.desc())
    )
    return [
        await _collection_response(collection, db)
        for collection in result.scalars().all()
    ]


@router.post(
    "/collections",
    response_model=ResearchCollectionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_research_collection(
    request: ResearchCollectionCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    collection = ResearchCollection(owner_id=current_user.id, name=request.name)
    db.add(collection)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        duplicate = await db.execute(
            select(ResearchCollection.id).where(
                ResearchCollection.owner_id == current_user.id,
                ResearchCollection.name == request.name,
            )
        )
        if duplicate.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="A collection with that name already exists") from exc
        raise
    await db.refresh(collection)
    return await _collection_response(collection, db)


@router.get("/collections/{collection_id}", response_model=ResearchCollectionResponse)
async def get_research_collection(
    collection_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    collection = await _owned_collection(collection_id, current_user.id, db)
    return await _collection_response(collection, db)


@router.post(
    "/collections/{collection_id}/passages",
    response_model=SavedPassageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def save_research_passage(
    collection_id: UUID,
    request: SavePassageRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    collection = await _owned_collection(collection_id, current_user.id, db)
    result = await db.execute(
        select(DocumentParagraph, Document)
        .join(Document, DocumentParagraph.document_id == Document.id)
        .where(
            DocumentParagraph.document_id == request.document_id,
            DocumentParagraph.paragraph_number == request.paragraph_number,
            Document.owner_id == current_user.id,
            Document.status == DocumentStatus.completed,
        )
    )
    source = result.one_or_none()
    if source is None:
        raise HTTPException(status_code=404, detail="Source paragraph not found")
    paragraph, document = source
    existing = await db.execute(
        select(SavedPassage.id).where(
            SavedPassage.collection_id == collection.id,
            SavedPassage.paragraph_id == paragraph.id,
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="This paragraph is already saved")

    saved = SavedPassage(
        collection_id=collection.id,
        paragraph_id=paragraph.id,
        note=request.note.strip() if request.note and request.note.strip() else None,
    )
    db.add(saved)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        duplicate = await db.execute(
            select(SavedPassage.id).where(
                SavedPassage.collection_id == collection.id,
                SavedPassage.paragraph_id == paragraph.id,
            )
        )
        if duplicate.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="This paragraph is already saved") from exc
        raise
    await db.refresh(saved)
    analysis_query = await db.execute(
        select(JudgmentAnalysis).where(JudgmentAnalysis.document_id == document.id)
    )
    analysis = analysis_query.scalar_one_or_none()
    analysis_data = analysis.result_json if analysis else None
    return SavedPassageResponse(
        id=saved.id,
        document_id=document.id,
        document_title=document.original_filename,
        case_title=_metadata_text(analysis_data, "case_title"),
        citation=_metadata_text(analysis_data, "citation"),
        court=_metadata_text(analysis_data, "court"),
        decision_date=_metadata_text(analysis_data, "decision_date"),
        paragraph_number=paragraph.paragraph_number,
        page_number=paragraph.page_number,
        text=paragraph.text,
        note=saved.note,
        created_at=saved.created_at,
    )
