from typing import Any
from uuid import UUID

from fastapi import HTTPException, status

from app.schemas.auth import AuthenticatedSession
from app.schemas.cases import (
    CaseCreate,
    CaseDetailResponse,
    CaseMessageInput,
    CaseMessageResponse,
    CaseMessagesReplaceRequest,
    CaseResponse,
    CaseUpdate,
    IntelligenceAssessmentResponse,
    IntelligenceAssessmentUpsert,
)
from app.services.supabase_rest import SupabaseRestClient


async def require_case_row(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> dict[str, Any]:
    rows = await rest.select(
        "cases",
        session.access_token,
        params={"id": f"eq.{case_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Case not found.",
        )
    return rows[0]


_require_case_row = require_case_row


async def list_cases(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
) -> list[CaseResponse]:
    rows = await rest.select(
        "cases",
        session.access_token,
        params={"select": "*", "order": "updated_at.desc"},
    )
    return [CaseResponse(**row) for row in rows]


async def create_case(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    payload: CaseCreate,
) -> CaseResponse:
    db_payload = payload.model_dump(mode="json", exclude_none=True)
    # Ownership is always derived from the verified JWT subject, never the request body.
    db_payload["user_id"] = str(session.user.id)

    rows = await rest.insert("cases", session.access_token, db_payload)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the created case.",
        )
    return CaseResponse(**rows[0])


async def get_case_detail(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> CaseDetailResponse:
    case_row = await _require_case_row(session, rest, case_id)
    message_rows = await rest.select(
        "case_messages",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*", "order": "sequence_no.asc"},
    )
    assessment_rows = await rest.select(
        "intelligence_assessments",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*"},
    )

    assessment = (
        IntelligenceAssessmentResponse(**assessment_rows[0])
        if assessment_rows
        else None
    )
    messages = [CaseMessageResponse(**row) for row in message_rows]
    return CaseDetailResponse(**case_row, messages=messages, assessment=assessment)


async def update_case(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: CaseUpdate,
) -> CaseResponse:
    patch_data = payload.model_dump(mode="json", exclude_unset=True)
    patch_data.pop("user_id", None)

    rows = await rest.update(
        "cases",
        session.access_token,
        params={"id": f"eq.{case_id}"},
        payload=patch_data,
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Case not found.",
        )
    return CaseResponse(**rows[0])


async def list_case_messages(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> list[CaseMessageResponse]:
    await _require_case_row(session, rest, case_id)
    rows = await rest.select(
        "case_messages",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*", "order": "sequence_no.asc"},
    )
    return [CaseMessageResponse(**row) for row in rows]


async def replace_case_messages(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: CaseMessagesReplaceRequest,
) -> list[CaseMessageResponse]:
    await _require_case_row(session, rest, case_id)

    if not payload.messages:
        await rest.delete(
            "case_messages",
            session.access_token,
            params={"case_id": f"eq.{case_id}"},
        )
        return []

    owner_id = str(session.user.id)
    case_id_str = str(case_id)
    db_rows: list[dict[str, Any]] = []
    sequences: list[int] = []

    for idx, msg in enumerate(payload.messages):
        seq = msg.sequence_no if msg.sequence_no is not None else idx
        sequences.append(seq)
        row = msg.model_dump(mode="json")
        row["case_id"] = case_id_str
        row["user_id"] = owner_id
        row["sequence_no"] = seq
        db_rows.append(row)

    db_rows.sort(key=lambda item: item["sequence_no"])
    seq_filter = ",".join(str(seq) for seq in sorted(sequences))
    await rest.delete(
        "case_messages",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "sequence_no": f"not.in.({seq_filter})"},
    )
    rows = await rest.upsert(
        "case_messages",
        session.access_token,
        db_rows,
        on_conflict="case_id,sequence_no",
    )
    rows.sort(key=lambda item: int(item["sequence_no"]))
    return [CaseMessageResponse(**row) for row in rows]


async def append_case_message(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: CaseMessageInput,
) -> CaseMessageResponse:
    await _require_case_row(session, rest, case_id)

    seq = payload.sequence_no
    if seq is None:
        tail = await rest.select(
            "case_messages",
            session.access_token,
            params={
                "case_id": f"eq.{case_id}",
                "select": "sequence_no",
                "order": "sequence_no.desc",
                "limit": "1",
            },
        )
        seq = (int(tail[0]["sequence_no"]) + 1) if tail else 0

    db_row = payload.model_dump(mode="json")
    db_row["case_id"] = str(case_id)
    db_row["user_id"] = str(session.user.id)
    db_row["sequence_no"] = seq

    rows = await rest.insert("case_messages", session.access_token, db_row)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the created message.",
        )
    return CaseMessageResponse(**rows[0])


async def get_intelligence_assessment(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> IntelligenceAssessmentResponse:
    await _require_case_row(session, rest, case_id)
    rows = await rest.select(
        "intelligence_assessments",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Intelligence assessment not found for this case.",
        )
    return IntelligenceAssessmentResponse(**rows[0])


async def upsert_intelligence_assessment(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
    payload: IntelligenceAssessmentUpsert,
) -> IntelligenceAssessmentResponse:
    await _require_case_row(session, rest, case_id)

    db_row = payload.model_dump(mode="json")
    db_row["case_id"] = str(case_id)
    db_row["user_id"] = str(session.user.id)

    rows = await rest.upsert(
        "intelligence_assessments",
        session.access_token,
        db_row,
        on_conflict="case_id",
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the saved intelligence assessment.",
        )
    return IntelligenceAssessmentResponse(**rows[0])
