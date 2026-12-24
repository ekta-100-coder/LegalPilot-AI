# LegalPilot AI — Module 0

LegalPilot AI is a modular monolith foundation for an Indian-law research platform. Module 0 provides authentication, user profiles, PDF upload and extraction, database infrastructure, Gemini provider abstractions, frontend navigation, and placeholders for future legal modules.

## Start locally

1. Copy `.env.example` to `.env` and configure database and optional Gemini values.
2. Run `docker compose up --build`.
3. Open `http://localhost:5173`.
4. Run migrations with `docker compose exec backend alembic upgrade head`.

PostgreSQL is exposed on port 5432. The backend API is at `http://localhost:8000/api/v1`.

## Development

```powershell
cd backend
python -m venv .venv
.\\.venv\\Scripts\\Activate.ps1
pip install -e ".[test]"
pytest -q

cd ..\frontend
npm install
npm test
npm run build
npm run dev
```

## Status

- Email/password authentication, profile updates, refresh-cookie sessions, Google identity verification, and optional email verification/password reset flows are implemented. Google sign-in and email actions remain unavailable until their respective environment configuration is supplied.
- PDF upload and extraction: implemented.
- Gemini generation and embedding abstractions: implemented; live API validation blocked until credentials and models are supplied.
- pgvector: enabled by migration; live database migration pending PostgreSQL availability.
- Future legal research modules: clearly marked previews only; no research results or AI actions are generated.

## Authentication configuration

Email/password registration and login work without third-party credentials. Access tokens are held in frontend memory. Refresh tokens are HttpOnly cookies, rotated on refresh, revoked on logout, and marked Secure in production. Google identity tokens are verified by the backend against the configured audience, issuer, signature, and expiry; matching email addresses are not automatically linked to existing password accounts.

### Optional Google Sign-In

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client and configure the consent screen.
2. Add the frontend origin (for local development, `http://localhost:5173`) to **Authorized JavaScript origins**.
3. Set `GOOGLE_CLIENT_ID` in the backend environment and apply the database migration.
4. The frontend uses Google's Identity Services popup credential flow. Its callback posts the Google ID token to `POST /api/v1/auth/google`; this flow does not use a redirect URI or client secret. The client ID is public configuration; no client secret is exposed or required.
5. If the client ID is unset, the Google button stays disabled with an explanation and email/password sign-in remains available.

### Optional email verification and password reset

Configure an SMTP relay in the backend environment:

```text
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_FROM_EMAIL=legalpilot@example.com
SMTP_STARTTLS=true
```

The sender supports STARTTLS SMTP and optional SMTP authentication. New password accounts require verification only when email delivery is configured; reset and verification action tokens are random, stored hashed, one-time, and expire according to `PASSWORD_RESET_TOKEN_MINUTES` and `EMAIL_VERIFICATION_TOKEN_HOURS`. When SMTP is not configured, those screens explain that email actions are unavailable instead of reporting a false success.

### Local testing and operational notes

1. Add the optional settings above to the local backend environment file (never commit it).
2. Run `alembic upgrade head` from `backend` before starting the API.
3. Start the frontend at `http://localhost:5173` and backend at `http://localhost:8000`.
4. For Google, use a test account allowed by the OAuth consent screen and verify the registered frontend origin matches exactly.

Authentication endpoints apply in-process per-client rate limits. These limits protect a single API process; production deployments with multiple workers should also enforce shared rate limits at the gateway or with a shared store. Refresh-cookie requests rely on the configured CORS origin and `SameSite=Lax`; deploy frontend and API on trusted same-site HTTPS origins in production.
