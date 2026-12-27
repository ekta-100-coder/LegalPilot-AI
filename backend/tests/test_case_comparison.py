from types import SimpleNamespace
from uuid import uuid4

import fitz
import httpx
import pytest
from google.genai import types
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.auth_rate_limit import AuthRateLimiter
from app.case_comparison import (
    CaseComparisonError,
    ComparisonSource,
    GeminiCaseComparisonAnalyzer,
)
from app.config import get_settings
from app.database import Base, get_db
from app.main import api_app, app
from app.routes.case_comparison import get_case_comparison_analyzer
from app.routes.judgments import get_judgment_analyzer
from app.schemas import (
    CaseComparisonAnalysis,
    CaseComparisonFinding,
    GroundedFinding,
    JudgmentUnderstanding,
)


def make_pdf(text: str) -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), text)
    content = document.tobytes()
    document.close()
    return content


def sample_understanding(filename: str) -> JudgmentUnderstanding:
    finding = GroundedFinding(
        text=f"Source-grounded facts from {filename}.",
        evidence_paragraphs=[1],
        confidence="high",
    )
    return JudgmentUnderstanding(
        case_title=GroundedFinding(
            text=filename,
            evidence_paragraphs=[1],
            confidence="high",
        ),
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
        important_paragraphs=[],
        concise_summary=finding,
        standard_summary=finding,
        detailed_summary=finding,
    )


@pytest.fixture
async def client(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret", "test-only-signing-secret")
    monkeypatch.setattr("app.auth_rate_limit.auth_rate_limiter", AuthRateLimiter())

    class MemoryStorage:
        def save(self, owner_id, filename, content):
            return f"test/{filename}"

        def delete(self, storage_key):
            return None

    monkeypatch.setattr("app.routes.documents.storage", lambda: MemoryStorage())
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


async def register_and_login(client, name: str) -> dict[str, str]:
    email = f"{uuid4().hex}@example.com"
    await client.post(
        "/api/v1/auth/register",
        json={"full_name": name, "email": email, "password": "valid-test-password"},
    )
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "valid-test-password"},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_gemini_comparison_retrieves_both_sources_and_checks_citations():
    first_call = types.FunctionCall(
        id="case-a-call",
        name="get_case_paragraphs",
        args={"case_key": "a", "start": 1, "end": 1},
    )
    second_call = types.FunctionCall(
        id="case-b-call",
        name="get_case_paragraphs",
        args={"case_key": "b", "start": 1, "end": 1},
    )
    tool_response = SimpleNamespace(
        function_calls=[first_call, second_call],
        candidates=[
            SimpleNamespace(
                content=types.Content(
                    role="model",
                    parts=[types.Part(function_call=first_call), types.Part(function_call=second_call)],
                )
            )
        ],
        text=None,
    )
    final_analysis = CaseComparisonAnalysis(
        similarities=[
            CaseComparisonFinding(
                area="facts",
                observation="Both judgments address an appeal.",
                case_a_paragraphs=[1],
                case_b_paragraphs=[1],
                confidence="medium",
            )
        ],
        differences=[],
    )
    final_response = SimpleNamespace(function_calls=[], text=final_analysis.model_dump_json())

    class Models:
        def __init__(self):
            self.calls = []

        def generate_content(self, **kwargs):
            self.calls.append(kwargs)
            return tool_response if len(self.calls) == 1 else final_response

    models = Models()
    analyzer = GeminiCaseComparisonAnalyzer(
        client=SimpleNamespace(models=models),
        model_name="test-model",
    )
    result = analyzer.compare(
        ComparisonSource(
            case_key="a",
            title="case-a.pdf",
            analysis={"facts": []},
            paragraphs=[SimpleNamespace(paragraph_number=1, page_number=1, text="Appeal facts.")],
        ),
        ComparisonSource(
            case_key="b",
            title="case-b.pdf",
            analysis={"facts": []},
            paragraphs=[SimpleNamespace(paragraph_number=1, page_number=1, text="Appeal facts.")],
        ),
    )

    assert result.similarities[0].case_a_paragraphs == [1]
    assert len(models.calls) == 2
    assert models.calls[1]["contents"][-2].parts[0].function_response.response["case_key"] == "a"
    assert models.calls[1]["contents"][-1].parts[0].function_response.response["case_key"] == "b"
    assert models.calls[1]["contents"][-1].parts[0].function_response.response["paragraphs"][0]["text"] == "Appeal facts."


def test_gemini_comparison_rejects_unretrieved_source_references():
    response = CaseComparisonAnalysis(
        similarities=[
            CaseComparisonFinding(
                area="facts",
                observation="Unsupported comparison.",
                case_a_paragraphs=[2],
                case_b_paragraphs=[1],
                confidence="low",
            )
        ],
        differences=[],
    )

    with pytest.raises(CaseComparisonError, match="source passage"):
        GeminiCaseComparisonAnalyzer._validate_result(
            response.model_dump_json(),
            {"a": {1}, "b": {1}},
        )


@pytest.mark.asyncio
async def test_comparison_requires_analyzed_owned_cases_and_persists_owner_scoped_results(client, caplog):
    class TestJudgmentAnalyzer:
        model_name = "test-judgment-model"

        def analyze(self, filename, paragraphs):
            return sample_understanding(filename)

    class TestComparisonAnalyzer:
        model_name = "test-comparison-model"

        def compare(self, case_a, case_b):
            assert case_a.title == "case-a.pdf"
            assert case_b.title == "case-b.pdf"
            assert case_a.analysis["case_title"]["text"] == "case-a.pdf"
            assert case_b.analysis["case_title"]["text"] == "case-b.pdf"
            return CaseComparisonAnalysis(
                similarities=[
                    CaseComparisonFinding(
                        area="facts",
                        observation="Both cases contain source-grounded appeal facts.",
                        case_a_paragraphs=[1],
                        case_b_paragraphs=[1],
                        confidence="medium",
                    )
                ],
                differences=[
                    CaseComparisonFinding(
                        area="outcomes",
                        observation="The uploaded judgments record different outcomes.",
                        case_a_paragraphs=[1],
                        case_b_paragraphs=[1],
                        confidence="low",
                    )
                ],
            )

    api_app.dependency_overrides[get_judgment_analyzer] = lambda: TestJudgmentAnalyzer()
    api_app.dependency_overrides[get_case_comparison_analyzer] = lambda: TestComparisonAnalyzer()
    headers = await register_and_login(client, "Comparison Owner")
    document_ids = []
    for name in ("case-a.pdf", "case-b.pdf"):
        uploaded = await client.post(
            "/api/v1/documents",
            headers=headers,
            files={"file": (name, make_pdf(f"Extracted source for {name}."), "application/pdf")},
        )
        assert uploaded.status_code == 201
        document_id = uploaded.json()["id"]
        document_ids.append(document_id)

    missing_analysis = await client.post(
        "/api/v1/case-comparisons",
        headers=headers,
        json={"document_ids": document_ids},
    )
    assert missing_analysis.status_code == 409

    duplicate_request = await client.post(
        "/api/v1/case-comparisons",
        headers=headers,
        json={"document_ids": [document_ids[0], document_ids[0]]},
    )
    assert duplicate_request.status_code == 422

    for document_id in document_ids:
        analyzed = await client.post(
            f"/api/v1/documents/{document_id}/understanding",
            headers=headers,
        )
        assert analyzed.status_code == 200

    created = await client.post(
        "/api/v1/case-comparisons",
        headers=headers,
        json={"document_ids": document_ids},
    )
    assert created.status_code == 201
    comparison = created.json()
    assert comparison["case_a"]["title"] == "case-a.pdf"
    assert comparison["case_b"]["title"] == "case-b.pdf"
    assert comparison["similarity_count"] == 1
    assert comparison["difference_count"] == 1
    assert comparison["model_name"] == "test-comparison-model"

    history = await client.get("/api/v1/case-comparisons", headers=headers)
    restored = await client.get(
        f"/api/v1/case-comparisons/{comparison['id']}",
        headers=headers,
    )
    assert len(history.json()) == 1
    assert history.json()[0]["id"] == comparison["id"]
    assert restored.json()["result"]["similarities"][0]["case_b_paragraphs"] == [1]

    class UnavailableComparisonAnalyzer:
        model_name = "test-comparison-model"

        def compare(self, case_a, case_b):
            raise httpx.ConnectError(
                "private provider details",
                request=httpx.Request("POST", "https://provider.invalid"),
            )

    api_app.dependency_overrides[get_case_comparison_analyzer] = (
        lambda: UnavailableComparisonAnalyzer()
    )
    with caplog.at_level("ERROR", logger="app.routes.case_comparison"):
        provider_failure = await client.post(
            "/api/v1/case-comparisons",
            headers=headers,
            json={"document_ids": document_ids},
        )
    assert provider_failure.status_code == 503
    assert provider_failure.json()["detail"] == (
        "Case comparison could not be completed. Please try again later."
    )
    provider_event = next(
        record for record in caplog.records
        if getattr(record, "event", None) == "case_comparison_failed"
    )
    assert provider_event.error_type == "ConnectError"
    assert "private provider details" not in repr(provider_event.__dict__)

    other_headers = await register_and_login(client, "Another Owner")
    private_comparison = await client.get(
        f"/api/v1/case-comparisons/{comparison['id']}",
        headers=other_headers,
    )
    private_create = await client.post(
        "/api/v1/case-comparisons",
        headers=other_headers,
        json={"document_ids": document_ids},
    )
    assert private_comparison.status_code == 404
    assert private_create.status_code == 404
    api_app.dependency_overrides.pop(get_judgment_analyzer, None)
    api_app.dependency_overrides.pop(get_case_comparison_analyzer, None)
