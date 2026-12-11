from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_EVIDENCE_BYTES = 10485760

ALLOWED_EVIDENCE_MIME_TYPES: frozenset[str] = frozenset(
    {
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
        "application/pdf",
        "message/rfc822",
        "text/plain",
    }
)

EvidenceUploadStatus = Literal["metadata_only", "pending_upload", "uploaded"]


class EvidenceMetadataCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    file_name: str = Field(..., max_length=255)
    mime_type: Optional[str] = Field(default=None, max_length=128)
    size_bytes: int = Field(..., ge=0, le=MAX_EVIDENCE_BYTES)
    legacy_client_id: Optional[str] = Field(default=None, max_length=200)

    @field_validator("file_name")
    @classmethod
    def validate_file_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned or ".." in cleaned or "/" in cleaned or "\\" in cleaned:
            raise ValueError("Invalid evidence file name.")
        return cleaned

    @field_validator("mime_type")
    @classmethod
    def validate_mime_type(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        normalized = v.split(";", 1)[0].strip().lower()
        if normalized not in ALLOWED_EVIDENCE_MIME_TYPES:
            raise ValueError("Unsupported evidence file MIME type.")
        return normalized

    @field_validator("legacy_client_id")
    @classmethod
    def normalize_legacy_client_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        stripped = v.strip()
        return stripped or None


class EvidenceFileResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    legacy_client_id: Optional[str] = None
    file_name: str
    mime_type: Optional[str] = None
    size_bytes: int
    storage_bucket: str
    storage_path: Optional[str] = None
    sha256_checksum: Optional[str] = None
    upload_status: EvidenceUploadStatus
    download_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime
