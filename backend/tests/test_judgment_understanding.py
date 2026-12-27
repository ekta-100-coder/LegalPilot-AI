from types import SimpleNamespace
from uuid import uuid4

import fitz
import pytest
from google.genai import types
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.config import get_settings
from app.auth_rate_limit import AuthRateLimiter
from app.database import Base, get_db
from app.judgment_understanding import GeminiJudgmentAnalyzer, JudgmentAnalysisError
from app.main import api_app, app
from app.models import DocumentParagraph
from app.routes.judgments import get_judgment_analyzer
from app.schemas import GroundedFinding, JudgmentUnderstanding


def make_pdf() -> bytes:
    document = fitz.open()
    first_page = document.new_page()
    first_page.insert_text((72, 72), "The claimant filed an appeal.")
    second_page = document.new_page()
    second_page.insert_text((72, 72), "The court allowed the appeal.")
    content = document.tobytes()
    document.close()
    return content


def sample_understanding(evidence_paragraph: int = 1) -> JudgmentUnderstanding:
    finding = GroundedFinding(
        text="The judgment records this finding.",
        evidence_paragraphs=[evidence_paragraph],
        confidence="high",
    )
    return JudgmentUnderstanding(
        case_title=finding,
        citation=None,
        court=None,
        decision_date=None,
        facts=[finding],
        issues=[],
        party_arguments=[],
        statutes=[],
        reasoning=[],
        final_decision=finding,
        legal_principles=[],
        important_paragraphs=[finding],
        concise_summary=finding,
        standard_summary=finding,
        detailed_summary=finding,
    )


@pytest.fixture
async def client(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret", "test-only-signing-secret")
    monkeypatch.setattr("app.auth_rate_limit.auth_rate_limiter", AuthRateLimiter())
    engine = create_async_engine(
        "sqlite+aiosqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def override_get_db():
        async with session_factory() as session:
            yield session

    api_app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(
        transport=ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as test_client:
        yield test_client
    api_app.dependency_overrides.clear()
    await engine.dispose()


@pytest.mark.asyncio
async def test_upload_persists_page_paragraphs_and_analysis_is_owner_scoped(client, monkeypatch):
    class TestAnalyzer:
        model_name = "test-model"

        def analyze(self, filename, paragraphs):
            assert filename == "judgment.pdf"
            assert [item.page_number for item in paragraphs] == [1, 2]
            return sample_understanding()

    api_app.dependency_overrides[get_judgment_analyzer] = lambda: TestAnalyzer()
    first_email = f"{uuid4().hex}@example.com"
    first_user = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "First User", "email": first_email, "password": "valid-test-password"},
    )
    first_login = await client.post(
        "/api/v1/auth/login",
        json={"email": first_email, "password": "valid-test-password"},
    )
    first_headers = {"Authorization": f"Bearer {first_login.json()['access_token']}"}
    uploaded = await client.post(
        "/api/v1/documents",
        headers=first_headers,
        files={"file": ("judgment.pdf", make_pdf(), "application/pdf")},
    )
    document_id = uploaded.json()["id"]
    analyzed = await client.post(
        f"/api/v1/documents/{document_id}/understanding",
        headers=first_headers,
    )

    assert first_user.status_code == 201
    assert uploaded.status_code == 201
    assert uploaded.json()["status"] == "completed"
    assert analyzed.status_code == 200
    assert analyzed.json()["model_name"] == "test-model"
    assert analyzed.json()["source_paragraphs"] == [
        {
            "paragraph_number": 1,
            "page_number": 1,
            "text": "The claimant filed an appeal.",
        }
    ]
    restored = await client.get(
        f"/api/v1/documents/{document_id}/understanding",
        headers=first_headers,
    )
    assert restored.status_code == 200
    assert restored.json()["result"]["concise_summary"]["text"] == "The judgment records this finding."

    second_email = f"{uuid4().hex}@example.com"
    await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Second User", "email": second_email, "password": "valid-test-password"},
    )
    second_login = await client.post(
        "/api/v1/auth/login",
        json={"email": second_email, "password": "valid-test-password"},
    )
    other_user = await client.get(
        f"/api/v1/documents/{document_id}/understanding",
        headers={"Authorization": f"Bearer {second_login.json()['access_token']}"},
    )
    assert other_user.status_code == 404
    api_app.dependency_overrides.pop(get_judgment_analyzer, None)


def test_analyzer_executes_source_paragraph_tool_and_validates_result():
    first_tool_call = types.FunctionCall(
        id="tool-call-1",
        name="get_document_paragraphs",
        args={"start": 1, "end": 1},
    )
    second_tool_call = types.FunctionCall(
        id="tool-call-2",
        name="get_document_paragraphs",
        args={"start": 2, "end": 2},
    )
    first_response = SimpleNamespace(
        function_calls=[first_tool_call],
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=[types.Part(function_call=first_tool_call)]))],
        text=None,
    )
    second_response = SimpleNamespace(
        function_calls=[second_tool_call],
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=[types.Part(function_call=second_tool_call)]))],
        text=None,
    )
    final_response = SimpleNamespace(function_calls=[], text=sample_understanding().model_dump_json())

    class Models:
        def __init__(self):
            self.calls = []

        def generate_content(self, **kwargs):
            self.calls.append(kwargs)
            return [first_response, second_response, final_response][len(self.calls) - 1]

    models = Models()
    analyzer = GeminiJudgmentAnalyzer(
        client=SimpleNamespace(models=models),
        model_name="test-model",
    )
    paragraphs = [
        DocumentParagraph(
            paragraph_number=1,
            page_number=1,
            text="Source text for the judgment.",
        ),
        DocumentParagraph(
            paragraph_number=2,
            page_number=2,
            text="Additional source text for the judgment.",
        ),
    ]

    result = analyzer.analyze("judgment.pdf", paragraphs)

    assert result.concise_summary.evidence_paragraphs == [1]
    assert len(models.calls) == 3
    function_response = models.calls[2]["contents"][-1].parts[0].function_response
    assert function_response.name == "get_document_paragraphs"
    assert function_response.response["paragraphs"][0]["text"] == "Additional source text for the judgment."


def test_analyzer_rejects_unknown_source_paragraph_references():
    analyzer = GeminiJudgmentAnalyzer(client=SimpleNamespace(), model_name="test-model")

    with pytest.raises(JudgmentAnalysisError, match="unknown source paragraph"):
        analyzer._validate_result(
            sample_understanding(evidence_paragraph=2).model_dump_json(),
            {1},
        )
