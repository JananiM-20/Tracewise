from datetime import date, datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SupportCategory = Literal[
    "financial_grievance",
    "legal_aid",
    "technical_support",
    "platform_support",
    "emotional_support",
]

SupportProviderKind = Literal[
    "official_government",
    "institutional_guidance",
    "independent_category",
]

SupportContactStatus = Literal[
    "Saved",
    "Planning to Contact",
    "Contacted",
    "No Longer Needed",
]

FollowUpSourceModule = Literal[
    "Protection & Recovery",
    "Discovery & Intelligence",
    "My Cases & Reports",
    "Support Marketplace",
]

FollowUpStatus = Literal["Pending", "In Progress", "Completed"]


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be blank.")
    return cleaned


class ProtectionProgressUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    completed: bool


class ProtectionProgressResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    recommendation_id: str
    completed: bool
    created_at: datetime
    updated_at: datetime


class SavedSupportUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., max_length=250)
    category: SupportCategory
    provider_kind: SupportProviderKind
    status: SupportContactStatus = "Saved"
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _require_non_blank(v, "Support title")

    @field_validator("notes")
    @classmethod
    def normalize_notes(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class SavedSupportUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Optional[SupportContactStatus] = None
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("status")
    @classmethod
    def reject_null_status(
        cls, v: Optional[SupportContactStatus]
    ) -> Optional[SupportContactStatus]:
        if v is None:
            raise ValueError("status must not be null.")
        return v

    @field_validator("notes")
    @classmethod
    def normalize_notes(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "SavedSupportUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")
        return self


class SavedSupportResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    option_id: str
    title: str
    category: SupportCategory
    provider_kind: SupportProviderKind
    status: SupportContactStatus
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class FollowUpCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., max_length=250)
    description: Optional[str] = Field(default=None, max_length=2000)
    source_module: FollowUpSourceModule
    origin_note: str = Field(..., max_length=500)
    status: FollowUpStatus = "Pending"
    due_date: Optional[date] = None
    source_key: Optional[str] = Field(default=None, max_length=300)
    legacy_client_id: Optional[str] = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _require_non_blank(v, "Follow-up title")

    @field_validator("origin_note")
    @classmethod
    def validate_origin_note(cls, v: str) -> str:
        return _require_non_blank(v, "Follow-up origin_note")

    @field_validator("description", "source_key", "legacy_client_id")
    @classmethod
    def normalize_optional_str(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class FollowUpUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Optional[FollowUpStatus] = None
    title: Optional[str] = Field(default=None, max_length=250)
    description: Optional[str] = Field(default=None, max_length=2000)
    due_date: Optional[date] = None

    @field_validator("status")
    @classmethod
    def reject_null_status(
        cls, v: Optional[FollowUpStatus]
    ) -> Optional[FollowUpStatus]:
        if v is None:
            raise ValueError("status must not be null.")
        return v

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("title must not be null.")
        return _require_non_blank(v, "Follow-up title")

    @field_validator("description")
    @classmethod
    def normalize_description(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "FollowUpUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")
        return self


class FollowUpResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    legacy_client_id: Optional[str] = None
    source_key: Optional[str] = None
    title: str
    description: Optional[str] = None
    source_module: FollowUpSourceModule
    origin_note: str
    status: FollowUpStatus
    due_date: Optional[date] = None
    created_at: datetime
    updated_at: datetime
