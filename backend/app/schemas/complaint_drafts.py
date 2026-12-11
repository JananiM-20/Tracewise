from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

DraftStatus = Literal["Draft", "Reviewed", "Exported"]

ComplaintSectionKey = Literal[
    "recipientAuthority",
    "complainantDetails",
    "subject",
    "incidentSummary",
    "chronologicalTimeline",
    "platformAccountDetails",
    "financialImpact",
    "informationExposed",
    "evidenceAvailable",
    "legalProvisions",
    "requestedAssistance",
    "formalClosing",
]


class ComplaintDraftSections(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recipientAuthority: str = ""
    complainantDetails: str = ""
    subject: str = ""
    incidentSummary: str = ""
    chronologicalTimeline: str = ""
    platformAccountDetails: str = ""
    financialImpact: str = ""
    informationExposed: str = ""
    evidenceAvailable: str = ""
    legalProvisions: str = ""
    requestedAssistance: str = ""
    formalClosing: str = ""


def _dedupe_preserve_order(values: list[ComplaintSectionKey]) -> list[ComplaintSectionKey]:
    return list(dict.fromkeys(values))


class ComplaintDraftUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: DraftStatus = "Draft"
    sections: ComplaintDraftSections
    generated_sections: ComplaintDraftSections
    confirmed_fields: list[ComplaintSectionKey] = Field(default_factory=list)
    edited_fields: list[ComplaintSectionKey] = Field(default_factory=list)
    last_saved_at: Optional[datetime] = None
    exported_at: Optional[datetime] = None

    @field_validator("confirmed_fields", "edited_fields")
    @classmethod
    def dedupe_section_keys(
        cls, v: list[ComplaintSectionKey]
    ) -> list[ComplaintSectionKey]:
        return _dedupe_preserve_order(v)


class ComplaintDraftResponse(BaseModel):
    id: UUID
    case_id: UUID
    user_id: UUID
    status: DraftStatus
    sections: ComplaintDraftSections
    generated_sections: ComplaintDraftSections
    confirmed_fields: list[ComplaintSectionKey] = Field(default_factory=list)
    edited_fields: list[ComplaintSectionKey] = Field(default_factory=list)
    last_saved_at: datetime
    exported_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
