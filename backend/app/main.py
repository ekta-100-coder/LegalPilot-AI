import logging
import re
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from app.config import get_settings
from app.routes import auth, case_comparison, documents, health, judgments, legal_evidence, system, users

settings = get_settings()
logger = logging.getLogger(__name__)
api_app = FastAPI(
    title="LegalPilot AI API",
    version="0.1.0",
    description="Module 0 platform foundation",
)


@api_app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception):
    route = request.scope.get("route")
    log_fields = {
        "event": "api_request_failed",
        "error_code": "internal_error",
        "error_type": type(exc).__name__,
        "http_method": request.method,
        "route": getattr(route, "path", "unmatched"),
    }
    if isinstance(exc, SQLAlchemyError):
        original = getattr(exc, "orig", None)
        sqlstate = getattr(original, "sqlstate", None) or getattr(original, "pgcode", None)
        if isinstance(sqlstate, str) and re.fullmatch(r"[0-9A-Z]{5}", sqlstate):
            log_fields["sqlstate"] = sqlstate
        log_fields["error_category"] = "database"
    else:
        log_fields["error_category"] = "internal"
    logger.error(
        "Request failed",
        extra=log_fields,
    )
    return JSONResponse(
        status_code=500,
        content={"code": "internal_error", "message": "An unexpected error occurred"},
    )

api_app.include_router(health.router, prefix="/api/v1")
api_app.include_router(system.router, prefix="/api/v1")
api_app.include_router(auth.router, prefix="/api/v1")
api_app.include_router(users.router, prefix="/api/v1")
api_app.include_router(documents.router, prefix="/api/v1")
api_app.include_router(judgments.router, prefix="/api/v1")
api_app.include_router(legal_evidence.router, prefix="/api/v1")
api_app.include_router(case_comparison.router, prefix="/api/v1")

allowed_origins = list(dict.fromkeys(
    origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()
))
if not allowed_origins or "*" in allowed_origins:
    raise RuntimeError("CORS_ORIGINS must contain explicit origins when credentials are enabled")

app = CORSMiddleware(
    app=api_app,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
