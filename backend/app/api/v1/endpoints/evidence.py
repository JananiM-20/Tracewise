from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status

from app.core.config import Settings, get_settings
from app.core.security import get_auth_session
from app.schemas.auth import AuthenticatedSession
from app.schemas.evidence import EvidenceFileResponse, EvidenceMetadataCreate
from app.services import evidence_service
from app.services.supabase_rest import SupabaseRestClient, get_supabase_rest_client
from app.services.supabase_storage import (
    SupabaseStorageClient,
    get_supabase_storage_client,
)

router = APIRouter()


@router.get("/{case_id}/evidence", response_model=list[EvidenceFileResponse])
async def list_evidence_files_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[EvidenceFileResponse]:
    """List evidence file records for a user-owned case."""
    return await evidence_service.list_evidence_files(session, rest, case_id)


@router.post(
    "/{case_id}/evidence",
    response_model=EvidenceFileResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_evidence_file_endpoint(
    case_id: UUID,
    file: UploadFile = File(...),
    legacy_client_id: Optional[str] = Form(default=None),
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
    storage: SupabaseStorageClient = Depends(get_supabase_storage_client),
    app_settings: Settings = Depends(get_settings),
) -> EvidenceFileResponse:
    """Upload a validated evidence file into the user-scoped private storage bucket."""
    return await evidence_service.upload_evidence_file(
        session=session,
        rest=rest,
        storage=storage,
        settings=app_settings,
        case_id=case_id,
        file=file,
        legacy_client_id=legacy_client_id,
    )


@router.post(
    "/{case_id}/evidence/metadata",
    response_model=EvidenceFileResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register_evidence_metadata_endpoint(
    case_id: UUID,
    payload: EvidenceMetadataCreate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
    app_settings: Settings = Depends(get_settings),
) -> EvidenceFileResponse:
    """Register metadata-only evidence entries (such as legacy local records)."""
    return await evidence_service.register_evidence_metadata(
        session=session,
        rest=rest,
        settings=app_settings,
        case_id=case_id,
        payload=payload,
    )


@router.get("/{case_id}/evidence/{evidence_id}/download")
async def download_evidence_file_endpoint(
    case_id: UUID,
    evidence_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
    storage: SupabaseStorageClient = Depends(get_supabase_storage_client),
) -> Response:
    """Stream an authenticated, user-owned evidence binary from private storage."""
    content, media_type, safe_filename = await evidence_service.download_evidence_file(
        session=session,
        rest=rest,
        storage=storage,
        case_id=case_id,
        evidence_id=evidence_id,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete(
    "/{case_id}/evidence/{evidence_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_evidence_file_endpoint(
    case_id: UUID,
    evidence_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
    storage: SupabaseStorageClient = Depends(get_supabase_storage_client),
) -> None:
    """Delete an evidence record and its private storage object for a user-owned case."""
    await evidence_service.delete_evidence_file(
        session=session,
        rest=rest,
        storage=storage,
        case_id=case_id,
        evidence_id=evidence_id,
    )
