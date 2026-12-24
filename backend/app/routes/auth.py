import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth_rate_limit import rate_limit_auth
from app.config import get_settings
from app.database import get_db
from app.email_service import EmailDeliveryError, send_action_email
from app.google_auth import verify_google_credential
from app.models import AuthSession, EmailActionToken, OAuthIdentity, User
from app.schemas import (
    AuthCapabilitiesResponse,
    EmailActionConfirm,
    EmailActionRequest,
    GoogleLoginRequest,
    LoginRequest,
    PasswordResetConfirm,
    TokenResponse,
    UserCreate,
    UserResponse,
)
from app.security import (
    create_access_token,
    create_refresh_token,
    get_current_user,
    hash_password,
    refresh_token_hash,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["authentication"])


def set_refresh_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        "refresh_token",
        token,
        httponly=True,
        secure=settings.app_env == "production",
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 86400,
        path="/api/v1/auth",
    )


def expire_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        "refresh_token",
        path="/api/v1/auth",
        httponly=True,
        secure=get_settings().app_env == "production",
        samesite="lax",
    )


async def start_session(user: User, response: Response, db: AsyncSession) -> TokenResponse:
    settings = get_settings()
    refresh = create_refresh_token()
    db.add(
        AuthSession(
            user_id=user.id,
            refresh_token_hash=refresh_token_hash(refresh),
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    await db.commit()
    set_refresh_cookie(response, refresh)
    return TokenResponse(access_token=create_access_token(user.id))


async def create_email_action_token(
    db: AsyncSession,
    user: User,
    action_type: str,
    expires_at: datetime,
) -> str:
    now = datetime.now(timezone.utc)
    existing = await db.execute(
        select(EmailActionToken).where(
            EmailActionToken.user_id == user.id,
            EmailActionToken.action_type == action_type,
            EmailActionToken.used_at.is_(None),
        )
    )
    for token_record in existing.scalars():
        token_record.used_at = now
    token = secrets.token_urlsafe(32)
    db.add(
        EmailActionToken(
            user_id=user.id,
            action_type=action_type,
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=expires_at,
        )
    )
    await db.commit()
    return token


async def send_email_action(user: User, action_type: str, token: str) -> None:
    try:
        await send_action_email(get_settings(), user.email, action_type, token)
    except EmailDeliveryError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is temporarily unavailable. Please try again later.",
        ) from error


@router.get("/capabilities", response_model=AuthCapabilitiesResponse)
async def auth_capabilities():
    settings = get_settings()
    return AuthCapabilitiesResponse(
        google_sign_in_enabled=bool(settings.google_client_id.strip()),
        google_client_id=settings.google_client_id.strip() or None,
        email_verification_enabled=settings.email_delivery_configured,
        password_reset_enabled=settings.email_delivery_configured,
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth("register", 10, 3600))],
)
async def register(payload: UserCreate, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    email = payload.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email is already registered")
    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        email_verified=not settings.email_delivery_configured,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Email is already registered") from error
    await db.refresh(user)
    if settings.email_delivery_configured:
        token = await create_email_action_token(
            db,
            user,
            "verify_email",
            datetime.now(timezone.utc) + timedelta(hours=settings.email_verification_token_hours),
        )
        await send_email_action(user, "verify_email", token)
    return user


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_auth("login", 20, 600))],
)
async def login(payload: LoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(User).where(User.email == payload.email.strip().lower(), User.is_active.is_(True))
    )
    user = result.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.email_verified:
        raise HTTPException(status_code=403, detail="Email verification required")
    return await start_session(user, response, db)


@router.post(
    "/google",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit_auth("google", 20, 600))],
)
async def google_login(payload: GoogleLoginRequest, response: Response, db: AsyncSession = Depends(get_db)):
    client_id = get_settings().google_client_id.strip()
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not configured")
    identity_claims = verify_google_credential(payload.credential, client_id)
    result = await db.execute(
        select(OAuthIdentity)
        .options(selectinload(OAuthIdentity.user))
        .where(
            OAuthIdentity.provider == "google",
            OAuthIdentity.provider_subject == identity_claims.subject,
        )
    )
    identity = result.scalar_one_or_none()
    if identity:
        user = identity.user
        if not user.is_active:
            raise HTTPException(status_code=403, detail="This account is unavailable")
        return await start_session(user, response, db)

    existing_user = await db.execute(select(User).where(User.email == identity_claims.email))
    if existing_user.scalar_one_or_none():
        raise HTTPException(
            status_code=409,
            detail="This email already has an account. Sign in with email and password; automatic account linking is disabled.",
        )

    user = User(
        email=identity_claims.email,
        full_name=identity_claims.full_name,
        password_hash=hash_password(secrets.token_urlsafe(48)),
        email_verified=True,
    )
    db.add(user)
    await db.flush()
    db.add(
        OAuthIdentity(
            user_id=user.id,
            provider="google",
            provider_subject=identity_claims.subject,
            email=identity_claims.email,
        )
    )
    try:
        await db.commit()
    except IntegrityError as error:
        await db.rollback()
        raise HTTPException(status_code=409, detail="This Google account could not be linked safely") from error
    await db.refresh(user)
    return await start_session(user, response, db)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
):
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh session missing")
    now = datetime.now(timezone.utc)
    result = await db.execute(
        select(AuthSession).options(selectinload(AuthSession.user)).where(
            AuthSession.refresh_token_hash == refresh_token_hash(refresh_token),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > now,
        )
    )
    session = result.scalar_one_or_none()
    if session is None or not session.user.is_active:
        expire_refresh_cookie(response)
        raise HTTPException(
            status_code=401,
            detail="Refresh session is invalid or expired",
            headers={"Set-Cookie": response.headers["set-cookie"]},
        )
    session.revoked_at = now
    return await start_session(session.user, response, db)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    refresh_token: str | None = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
):
    if refresh_token:
        result = await db.execute(
            select(AuthSession).where(AuthSession.refresh_token_hash == refresh_token_hash(refresh_token))
        )
        session = result.scalar_one_or_none()
        if session and session.revoked_at is None:
            session.revoked_at = datetime.now(timezone.utc)
            await db.commit()
    expire_refresh_cookie(response)


@router.post(
    "/password-reset/request",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(rate_limit_auth("password_reset_request", 10, 900))],
)
async def request_password_reset(payload: EmailActionRequest, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    if not settings.email_delivery_configured:
        raise HTTPException(status_code=503, detail="Password reset email is not configured")
    result = await db.execute(select(User).where(User.email == payload.email.strip().lower(), User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if user:
        token = await create_email_action_token(
            db,
            user,
            "password_reset",
            datetime.now(timezone.utc) + timedelta(minutes=settings.password_reset_token_minutes),
        )
        await send_email_action(user, "password_reset", token)
    return {"message": "If an active account exists for that email, password reset instructions have been sent."}


@router.post(
    "/password-reset/confirm",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(rate_limit_auth("password_reset_confirm", 20, 900))],
)
async def confirm_password_reset(
    payload: PasswordResetConfirm,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    token_hash = hashlib.sha256(payload.token.encode()).hexdigest()
    result = await db.execute(
        select(EmailActionToken).options(selectinload(EmailActionToken.user)).where(
            EmailActionToken.token_hash == token_hash,
            EmailActionToken.action_type == "password_reset",
            EmailActionToken.used_at.is_(None),
            EmailActionToken.expires_at > datetime.now(timezone.utc),
        )
    )
    token_record = result.scalar_one_or_none()
    if token_record is None:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired")
    user = token_record.user
    if not user.is_active:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired")
    now = datetime.now(timezone.utc)
    token_record.used_at = now
    user.password_hash = hash_password(payload.password)
    user.email_verified = True
    sessions = await db.execute(
        select(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
    )
    for session in sessions.scalars():
        session.revoked_at = now
    await db.commit()
    expire_refresh_cookie(response)


@router.post(
    "/email-verification/request",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(rate_limit_auth("email_verification_request", 10, 900))],
)
async def request_email_verification(payload: EmailActionRequest, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    if not settings.email_delivery_configured:
        raise HTTPException(status_code=503, detail="Email verification is not configured")
    result = await db.execute(select(User).where(User.email == payload.email.strip().lower(), User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if user and not user.email_verified:
        token = await create_email_action_token(
            db,
            user,
            "verify_email",
            datetime.now(timezone.utc) + timedelta(hours=settings.email_verification_token_hours),
        )
        await send_email_action(user, "verify_email", token)
    return {"message": "If verification is needed, instructions have been sent to that email address."}


@router.post(
    "/email-verification/confirm",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(rate_limit_auth("email_verification_confirm", 20, 900))],
)
async def confirm_email_verification(payload: EmailActionConfirm, db: AsyncSession = Depends(get_db)):
    token_hash = hashlib.sha256(payload.token.encode()).hexdigest()
    result = await db.execute(
        select(EmailActionToken).options(selectinload(EmailActionToken.user)).where(
            EmailActionToken.token_hash == token_hash,
            EmailActionToken.action_type == "verify_email",
            EmailActionToken.used_at.is_(None),
            EmailActionToken.expires_at > datetime.now(timezone.utc),
        )
    )
    token_record = result.scalar_one_or_none()
    if token_record is None:
        raise HTTPException(status_code=400, detail="This verification link is invalid or expired")
    token_record.used_at = datetime.now(timezone.utc)
    token_record.user.email_verified = True
    await db.commit()


@router.get("/me", response_model=UserResponse)
async def me(current_user: User = Depends(get_current_user)):
    return current_user
