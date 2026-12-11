from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status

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
    SupportContactStatus,
)
from app.services.case_service import require_case_row
from app.services.supabase_rest import SupabaseRestClient

_SUPPORT_TO_FOLLOWUP_STATUS: dict[SupportContactStatus, FollowUpStatus] = {
    "Saved": "Pending",
    "Planning to Contact": "Pending",
    "Contacted": "In Progress",
    "No Longer Needed": "Completed",
}


def _clean_path_identifier(value: str, label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"{label} must not be blank.",
        )
    return cleaned


# ---------------------------------------------------------------------------
# Protection & Recovery Progress
# ---------------------------------------------------------------------------


async def list_protection_progress(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: Optional[UUID] = None,
) -> list[ProtectionProgressResponse]:
    params: dict[str, str] = {"select": "*", "order": "updated_at.desc"}
    if case_id is not None:
        await require_case_row(session, rest, case_id)
        params["case_id"] = f"eq.{case_id}"

    rows = await rest.select("protection_progress", session.access_token, params=params)
    return [ProtectionProgressResponse(**row) for row in rows]


async def upsert_protection_progress(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    recommendation_id: str,
    payload: ProtectionProgressUpsert,
) -> ProtectionProgressResponse:
    rec_id = _clean_path_identifier(recommendation_id, "recommendation_id")
    await require_case_row(session, rest, case_id)

    db_row = {
        "case_id": str(case_id),
        "user_id": str(session.user.id),
        "recommendation_id": rec_id,
        "completed": payload.completed,
    }
    rows = await rest.upsert(
        "protection_progress",
        session.access_token,
        db_row,
        on_conflict="case_id,recommendation_id",
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the updated protection progress.",
        )

    # Synchronize matching Follow-up status if this recommendation is tracked there.
    source_key = f"{case_id}::{rec_id}"
    next_followup_status: FollowUpStatus = (
        "Completed" if payload.completed else "Pending"
    )
    linked = await rest.select(
        "follow_ups",
        session.access_token,
        params={
            "case_id": f"eq.{case_id}",
            "source_module": "eq.Protection & Recovery",
            "source_key": f"eq.{source_key}",
            "select": "id,status",
        },
    )
    if linked and linked[0].get("status") != next_followup_status:
        await rest.update(
            "follow_ups",
            session.access_token,
            params={"id": f"eq.{linked[0]['id']}"},
            payload={"status": next_followup_status},
            return_representation=False,
        )

    return ProtectionProgressResponse(**rows[0])


# ---------------------------------------------------------------------------
# Saved Support Resources
# ---------------------------------------------------------------------------


async def _sync_linked_support_followup(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: str,
    option_id: str,
    support_status: SupportContactStatus,
) -> None:
    source_key = f"{case_id}::support::{option_id}"
    mapped_status = _SUPPORT_TO_FOLLOWUP_STATUS[support_status]
    linked = await rest.select(
        "follow_ups",
        session.access_token,
        params={
            "case_id": f"eq.{case_id}",
            "source_module": "eq.Support Marketplace",
            "source_key": f"eq.{source_key}",
            "select": "id,status",
        },
    )
    if linked and linked[0].get("status") != mapped_status:
        await rest.update(
            "follow_ups",
            session.access_token,
            params={"id": f"eq.{linked[0]['id']}"},
            payload={"status": mapped_status},
            return_representation=False,
        )


async def list_saved_support(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: Optional[UUID] = None,
) -> list[SavedSupportResponse]:
    params: dict[str, str] = {"select": "*", "order": "updated_at.desc"}
    if case_id is not None:
        await require_case_row(session, rest, case_id)
        params["case_id"] = f"eq.{case_id}"

    rows = await rest.select("saved_support", session.access_token, params=params)
    return [SavedSupportResponse(**row) for row in rows]


async def upsert_saved_support(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    option_id: str,
    payload: SavedSupportUpsert,
) -> SavedSupportResponse:
    clean_option_id = _clean_path_identifier(option_id, "option_id")
    await require_case_row(session, rest, case_id)

    db_row = {
        "case_id": str(case_id),
        "user_id": str(session.user.id),
        "option_id": clean_option_id,
        "title": payload.title,
        "category": payload.category,
        "provider_kind": payload.provider_kind,
        "status": payload.status,
        "notes": payload.notes,
    }
    rows = await rest.upsert(
        "saved_support",
        session.access_token,
        db_row,
        on_conflict="case_id,option_id",
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the saved support resource.",
        )

    await _sync_linked_support_followup(
        session, rest, str(case_id), clean_option_id, payload.status
    )
    return SavedSupportResponse(**rows[0])


async def update_saved_support(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    saved_id: UUID,
    payload: SavedSupportUpdate,
) -> SavedSupportResponse:
    patch_data = payload.model_dump(mode="json", exclude_unset=True)
    patch_data.pop("user_id", None)

    rows = await rest.update(
        "saved_support",
        session.access_token,
        params={"id": f"eq.{saved_id}"},
        payload=patch_data,
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved support resource not found.",
        )
    updated = rows[0]
    if "status" in patch_data:
        await _sync_linked_support_followup(
            session,
            rest,
            str(updated["case_id"]),
            str(updated["option_id"]),
            updated["status"],
        )
    return SavedSupportResponse(**updated)


async def delete_saved_support(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    saved_id: UUID,
) -> None:
    existing = await rest.select(
        "saved_support",
        session.access_token,
        params={"id": f"eq.{saved_id}", "select": "*"},
    )
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved support resource not found.",
        )
    row = existing[0]
    source_key = f"{row['case_id']}::support::{row['option_id']}"
    await rest.delete(
        "follow_ups",
        session.access_token,
        params={
            "case_id": f"eq.{row['case_id']}",
            "source_module": "eq.Support Marketplace",
            "source_key": f"eq.{source_key}",
        },
    )

    deleted = await rest.delete(
        "saved_support",
        session.access_token,
        params={"id": f"eq.{saved_id}"},
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved support resource not found.",
        )


# ---------------------------------------------------------------------------
# Case Follow-ups
# ---------------------------------------------------------------------------


async def list_follow_ups(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    *,
    case_id: Optional[UUID] = None,
    status_filter: Optional[FollowUpStatus] = None,
) -> list[FollowUpResponse]:
    params: dict[str, str] = {"select": "*", "order": "created_at.desc"}
    if case_id is not None:
        await require_case_row(session, rest, case_id)
        params["case_id"] = f"eq.{case_id}"
    if status_filter is not None:
        params["status"] = f"eq.{status_filter}"

    rows = await rest.select("follow_ups", session.access_token, params=params)
    return [FollowUpResponse(**row) for row in rows]


async def create_follow_up(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: FollowUpCreate,
) -> FollowUpResponse:
    await require_case_row(session, rest, case_id)

    if payload.source_key is not None:
        existing = await rest.select(
            "follow_ups",
            session.access_token,
            params={
                "case_id": f"eq.{case_id}",
                "source_key": f"eq.{payload.source_key}",
                "select": "*",
            },
        )
        if existing:
            return FollowUpResponse(**existing[0])

    db_row = payload.model_dump(mode="json", exclude_none=True)
    db_row["case_id"] = str(case_id)
    db_row["user_id"] = str(session.user.id)

    rows = await rest.insert("follow_ups", session.access_token, db_row)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the created follow-up.",
        )
    return FollowUpResponse(**rows[0])


async def update_follow_up(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    follow_up_id: UUID,
    payload: FollowUpUpdate,
) -> FollowUpResponse:
    patch_data = payload.model_dump(mode="json", exclude_unset=True)
    patch_data.pop("user_id", None)

    rows = await rest.update(
        "follow_ups",
        session.access_token,
        params={"id": f"eq.{follow_up_id}"},
        payload=patch_data,
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Follow-up item not found.",
        )
    updated = rows[0]

    # Synchronize Protection & Recovery progress if linked.
    source_key = updated.get("source_key")
    if (
        "status" in patch_data
        and updated.get("source_module") == "Protection & Recovery"
        and isinstance(source_key, str)
        and source_key
    ):
        case_str = str(updated["case_id"])
        prefix = f"{case_str}::"
        rec_id = source_key[len(prefix) :] if source_key.startswith(prefix) else source_key
        if rec_id:
            await rest.upsert(
                "protection_progress",
                session.access_token,
                {
                    "case_id": case_str,
                    "user_id": str(session.user.id),
                    "recommendation_id": rec_id,
                    "completed": updated["status"] == "Completed",
                },
                on_conflict="case_id,recommendation_id",
                return_representation=False,
            )

    return FollowUpResponse(**updated)


async def delete_follow_up(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    follow_up_id: UUID,
) -> None:
    deleted = await rest.delete(
        "follow_ups",
        session.access_token,
        params={"id": f"eq.{follow_up_id}"},
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Follow-up item not found.",
        )
