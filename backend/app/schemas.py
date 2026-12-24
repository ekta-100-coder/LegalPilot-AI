import uuid
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


class ErrorResponse(BaseModel):
    code: str
    message: str


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)


class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    email_verified: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=1, max_length=8192)


class EmailActionRequest(BaseModel):
    email: EmailStr


class EmailActionConfirm(BaseModel):
    token: str = Field(min_length=32, max_length=256)


class PasswordResetConfirm(EmailActionConfirm):
    password: str = Field(min_length=8, max_length=128)


class AuthCapabilitiesResponse(BaseModel):
    google_sign_in_enabled: bool
    google_client_id: str | None
    email_verification_enabled: bool
    password_reset_enabled: bool


class DocumentResponse(BaseModel):
    id: uuid.UUID
    original_filename: str
    mime_type: str
    file_size: int
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
