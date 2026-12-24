from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        extra="ignore",
    )

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/legalpilot"
    direct_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/legalpilot"
    gemini_api_key: str = ""
    gemini_model: str = ""
    embedding_model: str = ""
    embedding_dimension: int = 768
    jwt_secret: str = "change-this-in-production"
    frontend_url: str = "http://localhost:5173"
    backend_url: str = "http://localhost:8000"
    app_env: str = "development"
    debug: bool = False
    upload_directory: str = "./uploads"
    max_upload_size: int = 10 * 1024 * 1024
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30
    google_client_id: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_starttls: bool = True
    password_reset_token_minutes: int = 30
    email_verification_token_hours: int = 24
    cors_origins: str = "http://localhost:5173"
    log_level: str = "INFO"

    @property
    def email_delivery_configured(self) -> bool:
        return bool(self.smtp_host.strip() and self.smtp_from_email.strip())

    @property
    def async_database_url(self) -> URL:
        url = make_url(self.database_url)
        query = dict(url.query)
        sslmode = query.pop("sslmode", None)
        query.pop("channel_binding", None)
        if sslmode is not None:
            query.setdefault("ssl", sslmode)
        return url.set(drivername="postgresql+asyncpg", query=query)


@lru_cache
def get_settings() -> Settings:
    return Settings()
