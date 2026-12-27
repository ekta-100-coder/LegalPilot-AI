import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field, field_validator


class ErrorResponse(BaseModel):
    code: str
    message: str


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)


class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    email_verified: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)


class EmailActionRequest(BaseModel):
    email: EmailStr


class EmailActionConfirm(BaseModel):
    token: str = Field(min_length=32, max_length=256)


class PasswordResetConfirm(EmailActionConfirm):
    password: str = Field(min_length=8, max_length=128)


class AuthCapabilitiesResponse(BaseModel):
    google_sign_in_enabled: bool
    google_client_id: str | None
    email_verification_enabled: bool
    password_reset_enabled: bool


class DocumentResponse(BaseModel):
    id: uuid.UUID
    original_filename: str
    mime_type: str
    file_size: int
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class GroundedFinding(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    evidence_paragraphs: list[int] = Field(default_factory=list, max_length=20)
    confidence: Literal["high", "medium", "low"] = "low"


class JudgmentUnderstanding(BaseModel):
    case_title: GroundedFinding | None = None
    citation: GroundedFinding | None = None
    court: GroundedFinding | None = None
    decision_date: GroundedFinding | None = None
    facts: list[GroundedFinding] = Field(default_factory=list, max_length=40)
    issues: list[GroundedFinding] = Field(default_factory=list, max_length=30)
    party_arguments: list[GroundedFinding] = Field(default_factory=list, max_length=40)
    statutes: list[GroundedFinding] = Field(default_factory=list, max_length=40)
    reasoning: list[GroundedFinding] = Field(default_factory=list, max_length=50)
    final_decision: GroundedFinding | None = None
    legal_principles: list[GroundedFinding] = Field(default_factory=list, max_length=40)
    important_paragraphs: list[GroundedFinding] = Field(default_factory=list, max_length=30)
    concise_summary: GroundedFinding
    standard_summary: GroundedFinding
    detailed_summary: GroundedFinding


class DocumentParagraphResponse(BaseModel):
    paragraph_number: int
    page_number: int
    text: str

    model_config = {"from_attributes": True}


class JudgmentAnalysisResponse(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    model_name: str
    result: JudgmentUnderstanding
    source_paragraphs: list[DocumentParagraphResponse]
    created_at: datetime
    updated_at: datetime


class LegalEvidenceSearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=500)
    top_k: int = Field(default=10, ge=1, le=30)
    document_ids: list[uuid.UUID] | None = Field(default=None, max_length=20)


class LegalEvidenceFindingResponse(BaseModel):
    document_id: uuid.UUID
    document_title: str
    case_title: str | None
    citation: str | None
    court: str | None
    decision_date: str | None
    paragraph_number: int
    page_number: int
    text: str
    context_before: str | None
    context_after: str | None
    bm25_score: float
    stance: Literal["supporting", "adverse", "neutral"]
    relevance: Literal["direct", "indirect"]
    explanation: str
    confidence: Literal["high", "medium", "low"]
    source_url: str


class LegalEvidenceSearchResponse(BaseModel):
    query: str
    scoring_method: Literal["BM25"]
    results: list[LegalEvidenceFindingResponse]


class ResearchCollectionCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        name = value.strip()
        if not name:
            raise ValueError("Collection name cannot be blank")
        return name


class SavePassageRequest(BaseModel):
    document_id: uuid.UUID
    paragraph_number: int = Field(ge=1)
    note: str | None = Field(default=None, max_length=2000)


class SavedPassageResponse(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    case_title: str | None
    citation: str | None
    court: str | None
    decision_date: str | None
    paragraph_number: int
    page_number: int
    text: str
    note: str | None
    created_at: datetime


class ResearchCollectionResponse(BaseModel):
    id: uuid.UUID
    name: str
    created_at: datetime
    passages: list[SavedPassageResponse]
