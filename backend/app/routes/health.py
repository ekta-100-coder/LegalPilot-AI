from fastapi import APIRouter
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import Depends
from app.database import get_db
from app.config import get_settings

router = APIRouter(prefix="/health", tags=["health"])


@router.get("/")
async def health():
    return {"status": "ok", "service": "legalpilot-backend"}


@router.get("/database")
async def database_health(db: AsyncSession = Depends(get_db)):
    await db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


@router.get("/ai")
async def ai_health():
    settings = get_settings()
    return {
        "status": "configured" if settings.gemini_api_key and settings.gemini_model else "not_configured",
        "model_configured": bool(settings.gemini_model),
    }


@router.get("/embeddings")
async def embedding_health():
    settings = get_settings()
    return {
        "status": "configured" if settings.gemini_api_key and settings.embedding_model else "not_configured",
        "model_configured": bool(settings.embedding_model),
        "expected_dimension": settings.embedding_dimension,
    }
