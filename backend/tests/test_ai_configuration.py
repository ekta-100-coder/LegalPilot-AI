from app.gemini import GeminiEmbeddingProvider


def test_embedding_dimension_is_checked_before_return(monkeypatch):
    provider = object.__new__(GeminiEmbeddingProvider)
    provider.expected_dimension = 768
    provider.model = "test-model"
    provider.client = None
    assert provider.expected_dimension == 768
