from fastapi import APIRouter

router = APIRouter(prefix="/system", tags=["system"])


@router.get("/version")
async def version():
    return {"name": "LegalPilot AI", "module": "0", "version": "0.1.0"}
