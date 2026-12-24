# System Architecture

LegalPilot AI uses a modular monolith: a React/TypeScript frontend and a FastAPI backend share deployment boundaries but are separated by API contracts. PostgreSQL stores foundation entities and pgvector is enabled for future retrieval features. External AI providers are isolated behind interfaces and adapters. No legal AI or RAG behavior is implemented in Module 0.
