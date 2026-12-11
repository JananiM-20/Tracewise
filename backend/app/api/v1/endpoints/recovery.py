from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.security import get_auth_session
from app.schemas.auth import AuthenticatedSession
from app.schemas.recovery import (
    FollowUpCreate,
    FollowUpResponse,
    FollowUpStatus,
    FollowUpUpdate,
    ProtectionProgressResponse,
    ProtectionProgressUpsert,
    SavedSupportResponse,
    SavedSupportUpdate,
    SavedSupportUpsert,
)
from app.services import recovery_service
from app.services.supabase_rest import SupabaseRestClient, get_supabase_rest_client

router = APIRouter()


# ---------------------------------------------------------------------------
# Protection Progress Endpoints
# ---------------------------------------------------------------------------


@router.get("/protection-progress", response_model=list[ProtectionProgressResponse])
async def list_all_protection_progress_endpoint(
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[ProtectionProgressResponse]:
    """List protection step completion states across the caller's cases."""
    return await recovery_service.list_protection_progress(session, rest)


@router.get(
    "/cases/{case_id}/protection-progress",
    response_model=list[ProtectionProgressResponse],
)
async def list_case_protection_progress_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[ProtectionProgressResponse]:
    """List protection step completion states for a specific user-owned case."""
    return await recovery_service.list_protection_progress(
        session, rest, case_id=case_id
    )


@router.put(
    "/cases/{case_id}/protection-progress/{recommendation_id}",
    response_model=ProtectionProgressResponse,
)
async def upsert_protection_progress_endpoint(
    case_id: UUID,
    recommendation_id: str,
    payload: ProtectionProgressUpsert,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> ProtectionProgressResponse:
    """Create or update completion state for a protection recommendation."""
    return await recovery_service.upsert_protection_progress(
        session, rest, case_id, recommendation_id, payload
    )


# ---------------------------------------------------------------------------
# Saved Support Resources Endpoints
# ---------------------------------------------------------------------------


@router.get("/saved-support", response_model=list[SavedSupportResponse])
async def list_all_saved_support_endpoint(
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[SavedSupportResponse]:
    """List all saved support channels across the caller's cases."""
    return await recovery_service.list_saved_support(session, rest)


@router.get(
    "/cases/{case_id}/saved-support",
    response_model=list[SavedSupportResponse],
)
async def list_case_saved_support_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[SavedSupportResponse]:
    """List saved support channels for a specific user-owned case."""
    return await recovery_service.list_saved_support(session, rest, case_id=case_id)


@router.put(
    "/cases/{case_id}/saved-support/{option_id}",
    response_model=SavedSupportResponse,
)
async def upsert_saved_support_endpoint(
    case_id: UUID,
    option_id: str,
    payload: SavedSupportUpsert,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> SavedSupportResponse:
    """Save or update a support resource linked to a user-owned case."""
    return await recovery_service.upsert_saved_support(
        session, rest, case_id, option_id, payload
    )


@router.patch("/saved-support/{saved_id}", response_model=SavedSupportResponse)
async def update_saved_support_endpoint(
    saved_id: UUID,
    payload: SavedSupportUpdate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> SavedSupportResponse:
    """Update status or notes for a saved support entry."""
    return await recovery_service.update_saved_support(session, rest, saved_id, payload)


@router.delete(
    "/saved-support/{saved_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_saved_support_endpoint(
    saved_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> None:
    """Remove a saved support entry and any linked Support Marketplace follow-up."""
    await recovery_service.delete_saved_support(session, rest, saved_id)


# ---------------------------------------------------------------------------
# Case Follow-ups Endpoints
# ---------------------------------------------------------------------------


@router.get("/follow-ups", response_model=list[FollowUpResponse])
async def list_follow_ups_endpoint(
    case_id: Optional[UUID] = Query(default=None),
    status_filter: Optional[FollowUpStatus] = Query(default=None, alias="status"),
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[FollowUpResponse]:
    """List follow-ups for the caller, optionally filtered by case or status."""
    return await recovery_service.list_follow_ups(
        session, rest, case_id=case_id, status_filter=status_filter
    )


@router.get(
    "/cases/{case_id}/follow-ups",
    response_model=list[FollowUpResponse],
)
async def list_case_follow_ups_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[FollowUpResponse]:
    """List follow-ups for a specific user-owned case."""
    return await recovery_service.list_follow_ups(session, rest, case_id=case_id)


@router.post(
    "/cases/{case_id}/follow-ups",
    response_model=FollowUpResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_follow_up_endpoint(
    case_id: UUID,
    payload: FollowUpCreate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> FollowUpResponse:
    """Create a follow-up item for a user-owned case (deduplicated by source_key)."""
    return await recovery_service.create_follow_up(session, rest, case_id, payload)


@router.patch("/follow-ups/{follow_up_id}", response_model=FollowUpResponse)
async def update_follow_up_endpoint(
    follow_up_id: UUID,
    payload: FollowUpUpdate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> FollowUpResponse:
    """Update follow-up status or details and sync protection progress if linked."""
    return await recovery_service.update_follow_up(
        session, rest, follow_up_id, payload
    )


@router.delete(
    "/follow-ups/{follow_up_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_follow_up_endpoint(
    follow_up_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> None:
    """Delete a follow-up item owned by the caller."""
    await recovery_service.delete_follow_up(session, rest, follow_up_id)
