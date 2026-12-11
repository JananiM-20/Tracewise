from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.security import get_auth_session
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
from app.services import case_service
from app.services.supabase_rest import SupabaseRestClient, get_supabase_rest_client

router = APIRouter()


@router.get("", response_model=list[CaseResponse])
async def list_cases_endpoint(
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[CaseResponse]:
    """List cases owned by the authenticated user."""
    return await case_service.list_cases(session, rest)


@router.post("", response_model=CaseResponse, status_code=status.HTTP_201_CREATED)
async def create_case_endpoint(
    payload: CaseCreate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> CaseResponse:
    """Create a new case scoped to the verified authenticated user."""
    return await case_service.create_case(session, rest, payload)


@router.get("/{case_id}", response_model=CaseDetailResponse)
async def get_case_detail_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> CaseDetailResponse:
    """Retrieve a single user-owned case along with messages and assessment."""
    return await case_service.get_case_detail(session, rest, case_id)


@router.patch("/{case_id}", response_model=CaseResponse)
async def update_case_endpoint(
    case_id: UUID,
    payload: CaseUpdate,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> CaseResponse:
    """Partially update an existing user-owned case."""
    return await case_service.update_case(session, rest, case_id, payload)


@router.get("/{case_id}/messages", response_model=list[CaseMessageResponse])
async def list_case_messages_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[CaseMessageResponse]:
    """Retrieve ordered conversation messages for a user-owned case."""
    return await case_service.list_case_messages(session, rest, case_id)


@router.put("/{case_id}/messages", response_model=list[CaseMessageResponse])
async def replace_case_messages_endpoint(
    case_id: UUID,
    payload: CaseMessagesReplaceRequest,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> list[CaseMessageResponse]:
    """Synchronize the ordered message transcript for a user-owned case."""
    return await case_service.replace_case_messages(session, rest, case_id, payload)


@router.post(
    "/{case_id}/messages",
    response_model=CaseMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def append_case_message_endpoint(
    case_id: UUID,
    payload: CaseMessageInput,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> CaseMessageResponse:
    """Append a single message to a user-owned case."""
    return await case_service.append_case_message(session, rest, case_id, payload)


@router.get("/{case_id}/assessment", response_model=IntelligenceAssessmentResponse)
async def get_intelligence_assessment_endpoint(
    case_id: UUID,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> IntelligenceAssessmentResponse:
    """Retrieve the 1:1 intelligence assessment for a user-owned case."""
    return await case_service.get_intelligence_assessment(session, rest, case_id)


@router.put("/{case_id}/assessment", response_model=IntelligenceAssessmentResponse)
async def upsert_intelligence_assessment_endpoint(
    case_id: UUID,
    payload: IntelligenceAssessmentUpsert,
    session: AuthenticatedSession = Depends(get_auth_session),
    rest: SupabaseRestClient = Depends(get_supabase_rest_client),
) -> IntelligenceAssessmentResponse:
    """Create or update the 1:1 intelligence assessment for a user-owned case."""
    return await case_service.upsert_intelligence_assessment(session, rest, case_id, payload)
