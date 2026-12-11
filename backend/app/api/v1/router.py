from fastapi import APIRouter
from app.api.v1.endpoints import (
    cases,
    complaint_drafts,
    evidence,
    health,
    me,
    recovery,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(me.router, tags=["Auth"])
api_router.include_router(cases.router, prefix="/cases", tags=["Cases"])
api_router.include_router(
    complaint_drafts.router, prefix="/cases", tags=["Complaint Drafts"]
)
api_router.include_router(evidence.router, prefix="/cases", tags=["Evidence"])
api_router.include_router(recovery.router, tags=["Recovery & Follow-ups"])
