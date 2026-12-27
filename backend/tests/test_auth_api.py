from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.config import get_settings
from app.database import Base, get_db
from app.main import api_app, app
from app.google_auth import GoogleIdentityClaims


@pytest.fixture
async def client(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret", "test-only-signing-secret")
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


@pytest.mark.asyncio
async def test_register_duplicate_normalized_email_and_safe_response(client):
    payload = {
        "full_name": "Test User",
        "email": "Audit.User@example.com",
        "password": "valid-test-password",
    }
    response = await client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 201
    assert response.json()["email"] == "audit.user@example.com"
    assert "password" not in response.json()
    assert "password_hash" not in response.json()

    duplicate = await client.post(
        "/api/v1/auth/register",
        json={**payload, "email": "AUDIT.USER@example.com"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Email is already registered"


@pytest.mark.asyncio
async def test_registration_rejects_invalid_email_and_short_password(client):
    invalid_email = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Test", "email": "not-an-email", "password": "valid-test-password"},
    )
    short_password = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Test", "email": "valid@example.com", "password": "short"},
    )
    assert invalid_email.status_code == 422
    assert short_password.status_code == 422


@pytest.mark.asyncio
async def test_login_jwt_and_protected_endpoint(client):
    email = f"{uuid4().hex}@example.com"
    password = "valid-test-password"
    origin = get_settings().cors_origins.split(",")[0].strip()
    registered = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Login Test", "email": email, "password": password},
    )
    assert registered.status_code == 201

    unknown = await client.post(
        "/api/v1/auth/login",
        json={"email": f"{uuid4().hex}@example.com", "password": password},
    )
    wrong_password = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "wrong-test-password"},
        headers={"Origin": origin},
    )
    assert unknown.status_code == 401
    assert wrong_password.status_code == 401
    assert wrong_password.headers["access-control-allow-origin"] == origin

    login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200
    assert login.json()["token_type"] == "bearer"
    assert login.cookies.get("refresh_token")
    token = login.json()["access_token"]
    claims = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"])
    assert claims["type"] == "access"

    protected = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    unauthorized = await client.get("/api/v1/auth/me")
    assert protected.status_code == 200
    assert protected.json()["email"] == email
    assert unauthorized.status_code == 401


@pytest.mark.asyncio
async def test_refresh_rotates_cookie_and_logout_revokes_active_refresh_token(client):
    email = f"{uuid4().hex}@example.com"
    password = "valid-test-password"
    await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Session Test", "email": email, "password": password},
    )
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    first_refresh = login.cookies.get("refresh_token")

    refreshed = await client.post("/api/v1/auth/refresh")
    second_refresh = refreshed.cookies.get("refresh_token")

    assert refreshed.status_code == 200
    assert first_refresh and second_refresh and first_refresh != second_refresh
    replay = await client.post("/api/v1/auth/refresh", cookies={"refresh_token": first_refresh})
    assert replay.status_code == 401
    expired_cookie = replay.headers["set-cookie"].lower()
    assert "path=/api/v1/auth" in expired_cookie
    assert "httponly" in expired_cookie
    assert "samesite=lax" in expired_cookie

    logged_out = await client.post("/api/v1/auth/logout", cookies={"refresh_token": second_refresh})
    after_logout = await client.post("/api/v1/auth/refresh", cookies={"refresh_token": second_refresh})
    assert logged_out.status_code == 204
    assert after_logout.status_code == 401


@pytest.mark.asyncio
async def test_google_sign_in_is_optional_and_refuses_automatic_password_account_linking(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "google_client_id", "")
    unavailable = await client.post("/api/v1/auth/google", json={"credential": "test-token"})
    assert unavailable.status_code == 503

    monkeypatch.setattr(settings, "google_client_id", "test-google-client.apps.googleusercontent.com")
    monkeypatch.setattr(
        "app.routes.auth.verify_google_credential",
        lambda credential, client_id: GoogleIdentityClaims(
            subject="google-subject-1",
            email="google-user@example.com",
            full_name="Google User",
        ),
    )
    new_user = await client.post("/api/v1/auth/google", json={"credential": "verified-test-token"})
    assert new_user.status_code == 200
    profile = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {new_user.json()['access_token']}"},
    )
    assert profile.status_code == 200
    assert profile.json()["email"] == "google-user@example.com"
    assert profile.json()["email_verified"] is True

    password_user_email = f"{uuid4().hex}@example.com"
    await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Password User", "email": password_user_email, "password": "valid-test-password"},
    )
    monkeypatch.setattr(
        "app.routes.auth.verify_google_credential",
        lambda credential, client_id: GoogleIdentityClaims(
            subject="different-google-subject",
            email=password_user_email,
            full_name="Password User",
        ),
    )
    linking = await client.post("/api/v1/auth/google", json={"credential": "another-verified-token"})
    assert linking.status_code == 409
    assert "automatic account linking is disabled" in linking.json()["detail"]


@pytest.mark.asyncio
async def test_configured_email_verification_and_password_reset_tokens_are_one_time(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "mail.example.test")
    monkeypatch.setattr(settings, "smtp_from_email", "legalpilot@example.test")
    sent: list[tuple[str, str, str]] = []

    async def capture_email(settings, recipient, action, token):
        sent.append((recipient, action, token))

    monkeypatch.setattr("app.routes.auth.send_action_email", capture_email)
    email = f"{uuid4().hex}@example.com"
    password = "valid-test-password"
    registered = await client.post(
        "/api/v1/auth/register",
        json={"full_name": "Verified User", "email": email, "password": password},
    )
    assert registered.status_code == 201
    assert registered.json()["email_verified"] is False
    assert sent[-1][1] == "verify_email"

    blocked_login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    verification = await client.post("/api/v1/auth/email-verification/confirm", json={"token": sent[-1][2]})
    verified_login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert blocked_login.status_code == 403
    assert verification.status_code == 204
    assert verified_login.status_code == 200

    reset_request = await client.post("/api/v1/auth/password-reset/request", json={"email": email})
    assert sent[-1][1] == "password_reset"
    reset_token = sent[-1][2]
    reset = await client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": reset_token, "password": "new-valid-password"},
    )
    reused = await client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": reset_token, "password": "another-valid-password"},
    )
    old_password = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    new_password = await client.post("/api/v1/auth/login", json={"email": email, "password": "new-valid-password"})
    assert reset_request.status_code == 202
    assert reset.status_code == 204
    assert reused.status_code == 400
    assert old_password.status_code == 401
    assert new_password.status_code == 200


@pytest.mark.asyncio
async def test_expired_jwt_is_rejected(client):
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
            "type": "access",
        },
        get_settings().jwt_secret,
        algorithm="HS256",
    )
    response = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401


def test_settings_load_root_env_and_normalize_neon_asyncpg_url():
    settings = get_settings()
    assert settings.model_config["env_file"].resolve().name == ".env"

    test_settings = type(settings)(
        database_url="postgresql://user:password@db.example.test/legalpilot?sslmode=require&channel_binding=require"
    )
    url = test_settings.async_database_url
    assert url.drivername == "postgresql+asyncpg"
    assert url.query["ssl"] == "require"
    assert "sslmode" not in url.query
    assert "channel_binding" not in url.query


@pytest.mark.asyncio
async def test_database_failure_returns_safe_error_and_cors_headers(client, caplog):
    async def broken_db():
        raise RuntimeError("internal database failure")
        yield

    api_app.dependency_overrides[get_db] = broken_db
    origin = get_settings().cors_origins.split(",")[0].strip()
    try:
        with caplog.at_level("ERROR", logger="app.main"):
            response = await client.post(
                "/api/v1/auth/login",
                json={"email": "failure@example.com", "password": "valid-test-password"},
                headers={"Origin": origin},
            )
    finally:
        api_app.dependency_overrides.pop(get_db, None)
    assert response.status_code == 500
    assert response.json() == {
        "code": "internal_error",
        "message": "An unexpected error occurred",
    }
    assert "internal database failure" not in response.text
    assert response.headers["access-control-allow-origin"] == origin
    event = next(record for record in caplog.records if record.name == "app.main")
    assert event.event == "api_request_failed"
    assert event.error_type == "RuntimeError"
    assert event.error_category == "internal"
    assert "internal database failure" not in repr(event.__dict__)


@pytest.mark.asyncio
async def test_database_error_log_records_sqlstate_without_sql_or_parameters(client, caplog):
    class DriverError(Exception):
        sqlstate = "42703"

    database_error = ProgrammingError(
        "SELECT users.email_verified",
        {"email": "sensitive@example.test"},
        DriverError("users.email_verified is missing"),
    )

    async def broken_db():
        raise database_error
        yield

    api_app.dependency_overrides[get_db] = broken_db
    try:
        with caplog.at_level("ERROR", logger="app.main"):
            response = await client.post(
                "/api/v1/auth/login",
                json={"email": "failure@example.com", "password": "valid-test-password"},
                headers={"Origin": get_settings().cors_origins.split(",")[0].strip()},
            )
    finally:
        api_app.dependency_overrides.pop(get_db, None)

    event = next(record for record in caplog.records if record.name == "app.main")
    assert response.status_code == 500
    assert response.json() == {
        "code": "internal_error",
        "message": "An unexpected error occurred",
    }
    assert event.error_type == "ProgrammingError"
    assert event.error_category == "database"
    assert event.sqlstate == "42703"
    assert "sensitive@example.test" not in repr(event.__dict__)
    assert "users.email_verified" not in repr(event.__dict__)


@pytest.mark.asyncio
async def test_login_rejects_invalid_payload(client):
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "not-an-email", "password": "valid-test-password"},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_login_cors_preflight_uses_explicit_origin(client):
    origin = get_settings().cors_origins.split(",")[0].strip()
    response = await client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert response.headers["access-control-allow-credentials"] == "true"
    assert "*" not in response.headers["access-control-allow-origin"]

    denied = await client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://unapproved.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in denied.headers
