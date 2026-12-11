from datetime import datetime
from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CaseStatus = Literal["Active", "Under Review", "Resolved"]
IncidentCategory = Literal[
    "",
    "financial_fraud",
    "phishing",
    "account_compromise",
    "identity_misuse",
    "online_harassment",
    "other",
]
RiskSeverity = Literal["Low", "Moderate", "High", "Critical"]
AssessmentConfidence = Literal["Low", "Moderate", "High"]
MessageRole = Literal["assistant", "user"]


def _validate_non_blank_title(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Case title must not be blank.")
    return cleaned


class CaseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    status: CaseStatus = "Active"
    category: Optional[IncidentCategory] = None
    incident_data: dict[str, Any] = Field(default_factory=dict)
    report_generated: bool = False
    legacy_client_id: Optional[str] = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _validate_non_blank_title(v)

    @field_validator("legacy_client_id")
    @classmethod
    def normalize_legacy_client_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        stripped = v.strip()
        return stripped or None


class CaseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = None
    status: Optional[CaseStatus] = None
    category: Optional[IncidentCategory] = None
    incident_data: Optional[dict[str, Any]] = None
    report_generated: Optional[bool] = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("Case title must not be null.")
        return _validate_non_blank_title(v)

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: Optional[CaseStatus]) -> Optional[CaseStatus]:
        if v is None:
            raise ValueError("Case status must not be null.")
        return v

    @field_validator("incident_data")
    @classmethod
    def validate_incident_data(cls, v: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
        if v is None:
            raise ValueError("incident_data must not be null.")
        return v

    @field_validator("report_generated")
    @classmethod
    def validate_report_generated(cls, v: Optional[bool]) -> Optional[bool]:
        if v is None:
            raise ValueError("report_generated must not be null.")
        return v

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> "CaseUpdate":
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")
        return self


class CaseResponse(BaseModel):
    id: UUID
    user_id: UUID
    legacy_client_id: Optional[str] = None
    title: str
    status: CaseStatus
    category: Optional[IncidentCategory] = None
    incident_data: dict[str, Any] = Field(default_factory=dict)
    report_generated: bool = False
    created_at: datetime
    updated_at: datetime


class CaseMessageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: MessageRole
    content: str
    sequence_no: Optional[int] = Field(default=None, ge=0)
    client_msg_id: Optional[str] = Field(default=None, max_length=200)
    question_id: Optional[str] = Field(default=None, max_length=200)
    ui_metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("content")
    @classmethod
    def validate_content(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("Message content must not be blank.")
        return v

    @field_validator("client_msg_id", "question_id")
    @classmethod
    def normalize_optional_id(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        stripped = v.strip()
        return stripped or None


class CaseMessagesReplaceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    messages: list[CaseMessageInput]

    @model_validator(mode="after")
    def validate_sequences(self) -> "CaseMessagesReplaceRequest":
        seen: set[int] = set()
        for idx, msg in enumerate(self.messages):
            seq = msg.sequence_no if msg.sequence_no is not None else idx
            if seq in seen:
                raise ValueError(f"Duplicate sequence_no: {seq}")
            seen.add(seq)
        return self


class CaseMessageResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    client_msg_id: Optional[str] = None
    sequence_no: int
    role: MessageRole
    content: str
    question_id: Optional[str] = None
    ui_metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class IntelligenceAssessmentUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    risk_severity: Optional[RiskSeverity] = None
    assessment_confidence: Optional[AssessmentConfidence] = None
    recovery_outlook: Optional[str] = None
    assessment_snapshot: dict[str, Any] = Field(default_factory=dict)
    executive_summary_note: Optional[str] = None
    complainant_context_note: Optional[str] = None
    reviewed_by_user: bool = False
    reviewed_at: Optional[datetime] = None


class IntelligenceAssessmentResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    risk_severity: Optional[RiskSeverity] = None
    assessment_confidence: Optional[AssessmentConfidence] = None
    recovery_outlook: Optional[str] = None
    assessment_snapshot: dict[str, Any] = Field(default_factory=dict)
    executive_summary_note: Optional[str] = None
    complainant_context_note: Optional[str] = None
    reviewed_by_user: bool = False
    reviewed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class CaseDetailResponse(CaseResponse):
    messages: list[CaseMessageResponse] = Field(default_factory=list)
    assessment: Optional[IntelligenceAssessmentResponse] = None
