from types import SimpleNamespace
from uuid import uuid4

import fitz
import httpx
import pytest
from google.genai import types
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.config import get_settings
from app.database import Base, get_db
from app.auth_rate_limit import AuthRateLimiter
from app.legal_evidence import (
    EvidenceAnalysisError,
    EvidenceCandidate,
    EvidenceClassification,
    GeminiEvidenceAnalyzer,
    rank_local_paragraphs,
)
from app.main import api_app, app
from app.routes.legal_evidence import get_evidence_analyzer


def make_pdf() -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), "The claimant filed an appeal. The appeal was filed promptly.")
    second_page = document.new_page()
    second_page.insert_text((72, 72), "The court dismissed the appeal as delayed.")
    content = document.tobytes()
    document.close()
    return content


def candidate(paragraph_number: int, text: str) -> EvidenceCandidate:
    return EvidenceCandidate(
        candidate_id=paragraph_number,
        document_id=uuid4(),
        document_title="judgment.pdf",
        case_title="Test judgment",
        court="Test court",
        citation=None,
        decision_date=None,
        paragraph_number=paragraph_number,
        page_number=paragraph_number,
        text=text,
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


def test_bm25_orders_repeated_lexical_matches_and_reports_no_unmatched_passages():
    candidates = [
        candidate(1, "appeal appeal filed"),
        candidate(2, "appeal was dismissed"),
        candidate(3, "contract interpretation"),
    ]

    ranked = rank_local_paragraphs("appeal filed", candidates, limit=3)
    none = rank_local_paragraphs("unrelated proposition", candidates, limit=3)

    assert ranked[0].paragraph_number == 1
    assert ranked[0].bm25_score > ranked[1].bm25_score > 0
    assert none == []
    sparse_ids = rank_local_paragraphs(
        "appeal",
        [candidate(17, "appeal filed"), candidate(91, "appeal dismissed")],
        limit=2,
    )
    assert [item.candidate_id for item in sparse_ids] == [1, 2]


def test_gemini_evidence_analyzer_reads_ranked_passages_and_validates_all_results():
    items = [candidate(1, "A passage supports the proposition."), candidate(2, "Another passage contradicts it.")]
    first_call = types.FunctionCall(
        id="evidence-call-1",
        name="get_ranked_legal_evidence",
        args={"start": 1, "end": 2},
    )
    tool_response = SimpleNamespace(
        function_calls=[first_call],
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=[types.Part(function_call=first_call)]))],
        text=None,
    )
    final_response = SimpleNamespace(
        function_calls=[],
        text='{"findings":['
        '{"candidate_id":1,"stance":"supporting","relevance":"direct","explanation":"The passage supports it.","confidence":"high"},'
        '{"candidate_id":2,"stance":"adverse","relevance":"indirect","explanation":"The passage cuts against it.","confidence":"medium"}]}',
    )

    class Models:
        def __init__(self):
            self.calls = []

        def generate_content(self, **kwargs):
            self.calls.append(kwargs)
            return tool_response if len(self.calls) == 1 else final_response

    models = Models()
    analyzer = GeminiEvidenceAnalyzer(client=SimpleNamespace(models=models), model_name="test-model")
    classifications = analyzer.classify("appeal allowed", items)

    assert [item.stance for item in classifications] == ["supporting", "adverse"]
    retrieved = models.calls[1]["contents"][-1].parts[0].function_response.response["passages"]
    assert [item["text"] for item in retrieved] == [item.text for item in items]


def test_gemini_client_uses_bounded_timeout_and_retries(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "gemini_api_key", "test-api-key")
    monkeypatch.setattr(settings, "gemini_model", "test-model")
    captured = {}
    monkeypatch.setattr(
        "app.legal_evidence.genai.Client",
        lambda **kwargs: captured.update(kwargs) or object(),
    )

    GeminiEvidenceAnalyzer()

    http_options = captured["http_options"]
    assert http_options.timeout == 30_000
    assert http_options.retry_options.attempts == 2


@pytest.mark.asyncio
async def test_local_search_saving_and_source_access_are_persisted_and_owner_scoped(client, caplog):
    class TestAnalyzer:
        model_name = "test-model"

        def classify(self, query, candidates):
            assert query == "appeal"
            return [
                EvidenceClassification(
                    candidate_id=item.candidate_id,
                    stance="supporting" if item.paragraph_number == 1 else "adverse",
                    relevance="direct" if item.paragraph_number == 1 else "indirect",
                    explanation="The passage is relevant to the issue.",
                    confidence="medium",
                )
                for item in candidates
            ]

    api_app.dependency_overrides[get_evidence_analyzer] = lambda: TestAnalyzer()
    owner_headers = await register_and_login(client, "Research Owner")
    uploaded = await client.post(
        "/api/v1/documents",
        headers=owner_headers,
        files={"file": ("judgment.pdf", make_pdf(), "application/pdf")},
    )
    document_id = uploaded.json()["id"]

    search = await client.post(
        "/api/v1/legal-evidence/search",
        headers=owner_headers,
        json={"query": "appeal", "top_k": 10},
    )
    results = search.json()["results"]
    assert search.status_code == 200
    assert search.json()["scoring_method"] == "BM25"
    assert len(results) == 2
    assert {item["stance"] for item in results} == {"supporting", "adverse"}
    assert all(item["bm25_score"] > 0 for item in results)
    assert any(
        item["context_after"] == "The court dismissed the appeal as delayed."
        for item in results
    )
    assert results[0]["source_url"] == (
        f"/documents/{results[0]['document_id']}/paragraphs/{results[0]['paragraph_number']}"
    )

    collection = await client.post(
        "/api/v1/legal-evidence/collections",
        headers=owner_headers,
        json={"name": "Appeal research"},
    )
    collection_id = collection.json()["id"]
    saved = await client.post(
        f"/api/v1/legal-evidence/collections/{collection_id}/passages",
        headers=owner_headers,
        json={
            "document_id": document_id,
            "paragraph_number": results[0]["paragraph_number"],
            "note": "Review this passage",
        },
    )
    assert collection.status_code == 201
    assert saved.status_code == 201
    assert saved.json()["text"]

    duplicate = await client.post(
        f"/api/v1/legal-evidence/collections/{collection_id}/passages",
        headers=owner_headers,
        json={
            "document_id": document_id,
            "paragraph_number": results[0]["paragraph_number"],
        },
    )
    saved_collection = await client.get(
        f"/api/v1/legal-evidence/collections/{collection_id}",
        headers=owner_headers,
    )
    source = await client.get(
        f"/api/v1/documents/{document_id}/paragraphs/{results[0]['paragraph_number']}",
        headers=owner_headers,
    )
    assert duplicate.status_code == 409
    assert len(saved_collection.json()["passages"]) == 1
    assert source.status_code == 200
    assert source.json()["page_number"] == results[0]["page_number"]

    other_headers = await register_and_login(client, "Other User")
    private_search = await client.get(
        f"/api/v1/legal-evidence/collections/{collection_id}",
        headers=other_headers,
    )
    private_source = await client.get(
        f"/api/v1/documents/{document_id}/paragraphs/1",
        headers=other_headers,
    )
    assert private_search.status_code == 404
    assert private_source.status_code == 404

    class BrokenAnalyzer:
        model_name = "test-model"

        def classify(self, query, candidates):
            raise EvidenceAnalysisError("private model response details")

    api_app.dependency_overrides[get_evidence_analyzer] = lambda: BrokenAnalyzer()
    with caplog.at_level("ERROR", logger="app.routes.legal_evidence"):
        provider_failure = await client.post(
            "/api/v1/legal-evidence/search",
            headers=owner_headers,
            json={"query": "appeal"},
        )
    assert provider_failure.status_code == 503
    assert provider_failure.json()["detail"] == "Legal evidence could not be classified. Please try again later."
    event = next(record for record in caplog.records if record.name == "app.routes.legal_evidence")
    assert event.event == "legal_evidence_classification_failed"
    assert event.error_type == "EvidenceAnalysisError"
    assert "private model response details" not in repr(event.__dict__)

    class UnavailableAnalyzer:
        model_name = "test-model"

        def classify(self, query, candidates):
            raise httpx.ConnectError(
                "private provider details",
                request=httpx.Request("POST", "https://provider.invalid"),
            )

    api_app.dependency_overrides[get_evidence_analyzer] = lambda: UnavailableAnalyzer()
    with caplog.at_level("ERROR", logger="app.routes.legal_evidence"):
        transport_failure = await client.post(
            "/api/v1/legal-evidence/search",
            headers=owner_headers,
            json={"query": "appeal"},
        )
    assert transport_failure.status_code == 503
    assert transport_failure.json()["detail"] == "Legal evidence could not be classified. Please try again later."
    transport_event = [
        record for record in caplog.records
        if getattr(record, "error_type", None) == "ConnectError"
    ][-1]
    assert "private provider details" not in repr(transport_event.__dict__)
    api_app.dependency_overrides.pop(get_evidence_analyzer, None)


def test_analyzer_rejects_an_unreturned_candidate():
    with pytest.raises(EvidenceAnalysisError, match="incomplete or unsupported"):
        GeminiEvidenceAnalyzer._validate_result(
            '{"findings":[{"candidate_id":2,"stance":"supporting","relevance":"direct",'
            '"explanation":"Unsupported paragraph.","confidence":"high"}]}',
            {1},
        )
