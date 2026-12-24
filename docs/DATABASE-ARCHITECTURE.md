# Database Architecture

Initial tables are users, authentication sessions, documents, document processing records, and user activity. UUID primary keys, foreign keys, indexes, and enum constraints are used. Alembic owns schema evolution. The migration creates the pgvector extension.
