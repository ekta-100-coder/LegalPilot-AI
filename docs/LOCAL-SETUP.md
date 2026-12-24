# Local Setup

Docker Compose runs PostgreSQL, the backend, and the frontend. After services start, execute `alembic upgrade head` in the backend container. Backend-only development uses SQLite test overrides where appropriate; PostgreSQL remains the production target.
