# Known Limitations

- Live PostgreSQL, Alembic, Gemini, and pgvector validation requires a running database and real credentials.
- Scanned PDFs are not OCR-enabled.
- Document uploads use local filesystem storage; malware scanning, cloud storage, and backups are not implemented.
- Authentication rate limiting is process-local and is not shared across multiple backend workers.
- Email verification and password reset require SMTP configuration.
- Google sign-in requires a configured Google client ID.
- The frontend profile page is read-only; backend profile updates exist.
- Refresh cookies use `SameSite=Lax`; cross-site browser deployments need an explicit CSRF strategy.
- Judgment Understanding now supports authenticated PDF analysis, source paragraph/page references, persisted results, and backend-controlled Gemini paragraph retrieval. Apply Alembic migrations through `20261219_0004` before using the legal-analysis features; previously uploaded PDFs need to be uploaded again to create paragraph references.
- Legal Evidence Retrieval searches only the current user's uploaded judgments using lexical BM25 ranking, Gemini passage classification, neighboring paragraph context, and saved research collections. It does not search external legal sources or perform semantic embedding retrieval; the BM25 score measures lexical match, not legal validity.
- Case Comparison uses previously analyzed, user-owned judgments, bounded Gemini retrieval of original extracted passages, source-validated similarities and differences, and persisted comparison history. Apply Alembic migrations through `20261219_0005` and configure Gemini before using it.
- Live Gemini analysis has not been validated with configured credentials. Scanned PDFs are not OCR-enabled, and AI findings still require human review against the original document.
- Judicial intelligence, human passage verification workflows, evaluation datasets, execution monitoring, and research-draft generation are not implemented.
