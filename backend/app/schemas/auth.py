from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class AuthenticatedUser(BaseModel):
    """Verified Supabase user identity extracted strictly from a validated JWT."""

    id: UUID
    email: Optional[str] = None
    role: str = "authenticated"


class AuthenticatedSession(BaseModel):
    """Verified user identity paired with the caller's bearer JWT for RLS forwarding."""

    user: AuthenticatedUser
    access_token: str = Field(..., repr=False)


class MeResponse(BaseModel):
    """Public-safe representation returned by GET /api/v1/me."""

    id: UUID
    email: Optional[str] = None
    role: str
