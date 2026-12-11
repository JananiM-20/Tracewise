from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.schemas.auth import AuthenticatedUser, MeResponse

router = APIRouter()


@router.get("/me", response_model=MeResponse)
async def read_current_user(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> MeResponse:
    """Returns the verified authenticated Supabase user's ID, email, and role."""
    return MeResponse(
        id=current_user.id,
        email=current_user.email,
        role=current_user.role,
    )
