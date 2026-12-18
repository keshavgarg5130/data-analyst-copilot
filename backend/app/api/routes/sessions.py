from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_copilot_service, get_session_service
from app.schemas.session import (
    MessageCreateRequest,
    MessageExchangeResponse,
    SessionCreateRequest,
    SessionDetailResponse,
    SessionListResponse,
    SessionSqlExecutionResponse,
    SessionSqlRequest,
    SessionUpdateRequest,
)
from app.services.copilot_service import CopilotService
from app.services.session_service import SessionService

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.post(
    "",
    response_model=SessionDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an analysis session",
)
def create_session(
    request: SessionCreateRequest,
    session_service: Annotated[SessionService, Depends(get_session_service)],
) -> SessionDetailResponse:
    """Create a session with optional initial dataset context."""
    return session_service.create_session(request)


@router.get(
    "",
    response_model=SessionListResponse,
    summary="List analysis sessions",
)
def list_sessions(
    session_service: Annotated[SessionService, Depends(get_session_service)],
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> SessionListResponse:
    """Return paginated sessions ordered by most recent activity."""
    return session_service.list_sessions(limit=limit, offset=offset)


@router.get(
    "/{session_id}",
    response_model=SessionDetailResponse,
    summary="Retrieve a session and its messages",
)
def get_session(
    session_id: UUID,
    session_service: Annotated[SessionService, Depends(get_session_service)],
) -> SessionDetailResponse:
    """Return session metadata and ordered chat history."""
    return session_service.get_session(str(session_id))


@router.patch(
    "/{session_id}",
    response_model=SessionDetailResponse,
    summary="Update session title or dataset context",
)
def update_session(
    session_id: UUID,
    request: SessionUpdateRequest,
    session_service: Annotated[SessionService, Depends(get_session_service)],
) -> SessionDetailResponse:
    """Update session metadata and authorized dataset list."""
    return session_service.update_session(str(session_id), request)


@router.delete(
    "/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    response_class=Response,
    summary="Delete a session and its messages",
)
def delete_session(
    session_id: UUID,
    session_service: Annotated[SessionService, Depends(get_session_service)],
) -> Response:
    """Delete a session and its cascaded chat messages."""
    session_service.delete_session(str(session_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{session_id}/messages",
    response_model=MessageExchangeResponse,
    summary="Ask the Copilot a question in a session",
)
def create_message(
    session_id: UUID,
    request: MessageCreateRequest,
    copilot_service: Annotated[CopilotService, Depends(get_copilot_service)],
) -> MessageExchangeResponse:
    """Run bounded tool-using analysis and persist the grounded exchange."""
    return copilot_service.send_message(str(session_id), request)


@router.post(
    "/{session_id}/sql",
    response_model=SessionSqlExecutionResponse,
    summary="Execute read-only SQL directly in a session",
)
def execute_session_sql(
    session_id: UUID,
    request: SessionSqlRequest,
    copilot_service: Annotated[CopilotService, Depends(get_copilot_service)],
) -> SessionSqlExecutionResponse:
    """Execute validated read-only SQL against a dataset in the session context."""
    return copilot_service.execute_sql(str(session_id), request)
