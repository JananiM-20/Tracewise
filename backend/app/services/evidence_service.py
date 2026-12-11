import hashlib
from pathlib import PurePosixPath
import re
from typing import Any, Optional
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile, status

from app.core.config import Settings
from app.schemas.auth import AuthenticatedSession
from app.schemas.evidence import (
    ALLOWED_EVIDENCE_MIME_TYPES,
    MAX_EVIDENCE_BYTES,
    EvidenceFileResponse,
    EvidenceMetadataCreate,
)
from app.services.case_service import require_case_row
from app.services.supabase_rest import SupabaseRestClient
from app.services.supabase_storage import SupabaseStorageClient

_DISALLOWED_EXTENSIONS: frozenset[str] = frozenset(
    {".html", ".htm", ".svg", ".js", ".mjs", ".exe", ".bat", ".cmd", ".ps1", ".sh"}
)

_FALLBACK_EXT_MIME: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".pdf": "application/pdf",
    ".eml": "message/rfc822",
    ".txt": "text/plain",
    ".log": "text/plain",
}


def _sanitize_filenames(raw_name: Optional[str]) -> tuple[str, str]:
    """Return (display_name, storage_safe_name) stripping traversal and invalid characters."""
    if not raw_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Evidence file name is required.",
        )
    normalized = raw_name.replace("\x00", "").replace("\\", "/")
    base = PurePosixPath(normalized).name.strip()
    if not base or base in (".", "..") or ".." in base:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid evidence file name.",
        )

    display_name = base[:255]
    safe_storage_name = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    if not safe_storage_name or ".." in safe_storage_name:
        safe_storage_name = "evidence_file"
    if len(safe_storage_name) > 150:
        stem = PurePosixPath(safe_storage_name).stem[:120]
        suffix = PurePosixPath(safe_storage_name).suffix[:20]
        safe_storage_name = f"{stem}{suffix}" if stem else f"evidence{suffix}"
    return display_name, safe_storage_name


def _resolve_validated_mime(filename: str, raw_content_type: Optional[str]) -> str:
    ext = PurePosixPath(filename).suffix.lower()
    if ext in _DISALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="This file type is not permitted for evidence uploads.",
        )

    cleaned_ct = (raw_content_type or "").split(";", 1)[0].strip().lower()
    if cleaned_ct in ALLOWED_EVIDENCE_MIME_TYPES:
        return cleaned_ct

    if cleaned_ct in ("", "application/octet-stream") and ext in _FALLBACK_EXT_MIME:
        return _FALLBACK_EXT_MIME[ext]

    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Unsupported evidence MIME type. Allowed types: PNG, JPG, WEBP, GIF, PDF, EML, TXT.",
    )


def _to_evidence_response(row: dict[str, Any]) -> EvidenceFileResponse:
    download_url: Optional[str] = None
    if row.get("upload_status") == "uploaded" and row.get("storage_path"):
        download_url = f"/api/v1/cases/{row['case_id']}/evidence/{row['id']}/download"
    return EvidenceFileResponse(**row, download_url=download_url)


async def list_evidence_files(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    case_id: UUID,
) -> list[EvidenceFileResponse]:
    await require_case_row(session, rest, case_id)
    rows = await rest.select(
        "evidence_files",
        session.access_token,
        params={"case_id": f"eq.{case_id}", "select": "*", "order": "created_at.asc"},
    )
    return [_to_evidence_response(row) for row in rows]


async def register_evidence_metadata(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    settings: Settings,
    case_id: UUID,
    payload: EvidenceMetadataCreate,
) -> EvidenceFileResponse:
    await require_case_row(session, rest, case_id)
    display_name, _ = _sanitize_filenames(payload.file_name)

    db_row: dict[str, Any] = {
        "case_id": str(case_id),
        "user_id": str(session.user.id),
        "file_name": display_name,
        "mime_type": payload.mime_type,
        "size_bytes": payload.size_bytes,
        "storage_bucket": settings.EVIDENCE_STORAGE_BUCKET.strip() or "evidence-private",
        "storage_path": None,
        "upload_status": "metadata_only",
    }
    if payload.legacy_client_id is not None:
        db_row["legacy_client_id"] = payload.legacy_client_id

    rows = await rest.insert("evidence_files", session.access_token, db_row)
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the registered evidence record.",
        )
    return _to_evidence_response(rows[0])


async def upload_evidence_file(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    storage: SupabaseStorageClient,
    settings: Settings,
    case_id: UUID,
    file: UploadFile,
    legacy_client_id: Optional[str] = None,
) -> EvidenceFileResponse:
    await require_case_row(session, rest, case_id)

    display_name, safe_storage_name = _sanitize_filenames(file.filename)
    resolved_mime = _resolve_validated_mime(display_name, file.content_type)

    max_bytes = min(settings.MAX_EVIDENCE_FILE_BYTES, MAX_EVIDENCE_BYTES)
    raw_bytes = await file.read(max_bytes + 1)
    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Evidence file must not be empty.",
        )
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Evidence file exceeds maximum allowed size of 10 MB.",
        )

    evidence_id = uuid4()
    bucket = settings.EVIDENCE_STORAGE_BUCKET.strip() or "evidence-private"
    storage_path = f"{session.user.id}/{case_id}/{evidence_id}/{safe_storage_name}"
    sha256_hex = hashlib.sha256(raw_bytes).hexdigest()

    db_row: dict[str, Any] = {
        "id": str(evidence_id),
        "case_id": str(case_id),
        "user_id": str(session.user.id),
        "file_name": display_name,
        "mime_type": resolved_mime,
        "size_bytes": len(raw_bytes),
        "storage_bucket": bucket,
        "storage_path": storage_path,
        "sha256_checksum": sha256_hex,
        "upload_status": "pending_upload",
    }
    if legacy_client_id and legacy_client_id.strip():
        db_row["legacy_client_id"] = legacy_client_id.strip()[:200]

    # Step 1: Register pending DB row so Storage RLS policy can verify ownership.
    inserted = await rest.insert("evidence_files", session.access_token, db_row)
    if not inserted:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not return the pending evidence record.",
        )

    # Step 2: Upload binary directly to private Storage under user JWT.
    try:
        await storage.upload_object(
            bucket=bucket,
            storage_path=storage_path,
            content=raw_bytes,
            content_type=resolved_mime,
            access_token=session.access_token,
        )
    except Exception:
        try:
            await rest.delete(
                "evidence_files",
                session.access_token,
                params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}"},
            )
        except Exception:
            pass
        raise

    # Step 3: Mark DB record uploaded after private storage write succeeds.
    try:
        updated = await rest.update(
            "evidence_files",
            session.access_token,
            params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}"},
            payload={"upload_status": "uploaded"},
        )
    except Exception:
        try:
            await storage.delete_object(
                bucket=bucket,
                storage_path=storage_path,
                access_token=session.access_token,
                ignore_missing=True,
            )
        except Exception:
            pass
        try:
            await rest.delete(
                "evidence_files",
                session.access_token,
                params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}"},
            )
        except Exception:
            pass
        raise

    if not updated:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Database did not confirm evidence upload completion.",
        )
    return _to_evidence_response(updated[0])


async def download_evidence_file(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    storage: SupabaseStorageClient,
    case_id: UUID,
    evidence_id: UUID,
) -> tuple[bytes, str, str]:
    rows = await rest.select(
        "evidence_files",
        session.access_token,
        params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence file not found.",
        )
    row = rows[0]
    storage_path = row.get("storage_path")
    if row.get("upload_status") != "uploaded" or not isinstance(storage_path, str):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence file content is not uploaded in private storage.",
        )

    expected_prefix = f"{session.user.id}/{case_id}/{evidence_id}/"
    if not storage_path.startswith(expected_prefix) or ".." in storage_path:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to access this evidence file.",
        )

    content, storage_mime = await storage.download_authenticated_object(
        bucket=row.get("storage_bucket") or "evidence-private",
        storage_path=storage_path,
        access_token=session.access_token,
    )
    media_type = row.get("mime_type") or storage_mime or "application/octet-stream"
    _, safe_download_name = _sanitize_filenames(row.get("file_name"))
    return content, media_type, safe_download_name


async def delete_evidence_file(
    session: AuthenticatedSession,
    rest: SupabaseRestClient,
    storage: SupabaseStorageClient,
    case_id: UUID,
    evidence_id: UUID,
) -> None:
    rows = await rest.select(
        "evidence_files",
        session.access_token,
        params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}", "select": "*"},
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence file not found.",
        )
    row = rows[0]
    storage_path = row.get("storage_path")
    if isinstance(storage_path, str) and storage_path:
        await storage.delete_object(
            bucket=row.get("storage_bucket") or "evidence-private",
            storage_path=storage_path,
            access_token=session.access_token,
            ignore_missing=True,
        )

    deleted = await rest.delete(
        "evidence_files",
        session.access_token,
        params={"id": f"eq.{evidence_id}", "case_id": f"eq.{case_id}"},
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence file not found.",
        )
