from google import genai
from google.genai import types
from app.ai import EmbeddingProvider, GenerationProvider
from app.config import get_settings


class GeminiGenerationProvider(GenerationProvider):
    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        settings = get_settings()
        self.api_key = api_key or settings.gemini_api_key
        self.model = model or settings.gemini_model
        if not self.api_key:
            raise RuntimeError("Gemini API key is not configured")
        if not self.model:
            raise RuntimeError("Gemini generation model is not configured")
        self.client = genai.Client(api_key=self.api_key)

    def generate(self, prompt: str) -> str:
        response = self.client.models.generate_content(model=self.model, contents=prompt)
        return response.text or ""


class GeminiEmbeddingProvider(EmbeddingProvider):
    def __init__(self, api_key: str | None = None, model: str | None = None, expected_dimension: int | None = None) -> None:
        settings = get_settings()
        self.api_key = api_key or settings.gemini_api_key
        self.model = model or settings.embedding_model
        self.expected_dimension = expected_dimension or settings.embedding_dimension
        if not self.api_key:
            raise RuntimeError("Gemini API key is not configured")
        if not self.model:
            raise RuntimeError("Gemini embedding model is not configured")
        self.client = genai.Client(api_key=self.api_key)

    def embed(self, text: str) -> list[float]:
        if not text.strip():
            raise ValueError("Embedding text cannot be empty")
        response = self.client.models.embed_content(model=self.model, contents=text)
        vectors = getattr(response, "embeddings", None)
        if not vectors:
            raise RuntimeError("Embedding provider returned no values")
        vector = getattr(vectors[0], "values", None)
        if vector is None:
            raise RuntimeError("Embedding provider returned an invalid response")
        if len(vector) != self.expected_dimension:
            raise RuntimeError(
                f"Embedding dimension mismatch: expected {self.expected_dimension}, received {len(vector)}"
            )
        if any(not isinstance(value, (int, float)) for value in vector):
            raise RuntimeError("Embedding provider returned a non-numeric vector")
        return [float(value) for value in vector]
