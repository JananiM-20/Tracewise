from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()

class HealthResponse(BaseModel):
    status: str
    service: str
    version: str

@router.get("/health", response_model=HealthResponse)
async def check_health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="CyberX API",
        version="0.1.0"
    )
