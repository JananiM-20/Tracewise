from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status

from app.schemas.auth import AuthenticatedSession
from app.schemas.complaint_drafts import (
    ComplaintDraftResponse,
    ComplaintDraftUpsert,
)
from app.services.case_service import require_case_row
from app.services.supabase_rest import SupabaseRestClient


async def get_complaint_draft(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> ComplaintDraftResponse:
    await require_case_row(session, rest, case_id)
    rows = await rest.select(
        "complaint_drafts",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Complaint draft not found for this case.",
        )
    return ComplaintDraftResponse(**rows[0])


async def upsert_complaint_draft(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: ComplaintDraftUpsert,
) -> ComplaintDraftResponse:
    await require_case_row(session, rest, case_id)

    saved_at = payload.last_saved_at or datetime.now(timezone.utc)
    db_row = {
        "case_id": str(case_id),
        "user_id": str(session.user.id),
        "status": payload.status,
        "sections": payload.sections.model_dump(mode="json"),
        "generated_sections": payload.generated_sections.model_dump(mode="json"),
        "confirmed_fields": list(payload.confirmed_fields),
        "edited_fields": list(payload.edited_fields),
        "last_saved_at": saved_at.isoformat(),
        "exported_at": payload.exported_at.isoformat() if payload.exported_at else None,
    }

    rows = await rest.upsert(
        "complaint_drafts",
        session.access_token,
        db_row,
        on_conflict="case_id",
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the saved complaint draft.",
        )
    return ComplaintDraftResponse(**rows[0])
