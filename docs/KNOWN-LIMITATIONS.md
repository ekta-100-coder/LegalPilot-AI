# Known Limitations

- Live PostgreSQL, Alembic, Gemini, and pgvector validation requires a running database and real credentials.
- Scanned PDFs are not OCR-enabled.
- Malware scanning, cloud storage, backups, rate limiting, email verification, password recovery, and refresh-token rotation are not implemented.
- The frontend profile page is read-only; backend profile updates exist.
- Refresh cookies require CSRF controls if cross-site browser flows are enabled in production.
