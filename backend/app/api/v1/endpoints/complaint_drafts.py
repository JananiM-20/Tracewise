from uuid import UUID

from fastapi import APIRouter, Depends

from app.core.security import get_auth_session
from app.schemas.auth import AuthenticatedSession
from app.schemas.complaint_drafts import (
    ComplaintDraftResponse,
    ComplaintDraftUpsert,
)
from app.services import complaint_draft_service
from app.services.supabase_rest import SupabaseRestClient, get_supabase_rest_client

router = APIRouter()


@router.get("/{case_id}/complaint-draft", response_model=ComplaintDraftResponse)
async def get_complaint_draft_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> ComplaintDraftResponse:
    """Retrieve the 1:1 formal complaint draft for a user-owned case."""
    return await complaint_draft_service.get_complaint_draft(session, rest, case_id)


@router.put("/{case_id}/complaint-draft", response_model=ComplaintDraftResponse)
async def upsert_complaint_draft_endpoint(
    case_id: UUID,
    payload: ComplaintDraftUpsert,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> ComplaintDraftResponse:
    """Create or update the 1:1 formal complaint draft for a user-owned case."""
    return await complaint_draft_service.upsert_complaint_draft(
        session, rest, case_id, payload
    )
