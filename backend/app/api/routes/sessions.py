from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import get_session_service
from app.schemas.session import (
    QueryRequest,
    QueryResponse,
    SessionCreate,
    SessionDatasetsUpdate,
    SessionListResponse,
    SessionMessagesResponse,
    SessionResponse,
)
from app.services.session_service import SessionService

router = APIRouter(prefix="/sessions", tags=["sessions"])

SessionSvc = Annotated[SessionService, Depends(get_session_service)]


@router.post("", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
def create_session(payload: SessionCreate, service: SessionSvc) -> SessionResponse:
    return service.create(payload)


@router.get("", response_model=SessionListResponse)
def list_sessions(
    service: SessionSvc,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> SessionListResponse:
    return service.list_page(limit=limit, offset=offset)


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(session_id: str, service: SessionSvc) -> SessionResponse:
    return service.get(session_id)


@router.put("/{session_id}/datasets", response_model=SessionResponse)
def update_session_datasets(
    session_id: str, payload: SessionDatasetsUpdate, service: SessionSvc
) -> SessionResponse:
    """Replace the session's selected datasets and active dataset."""
    return service.update_datasets(session_id, payload)


@router.post("/{session_id}/queries", response_model=QueryResponse)
def ask_question(session_id: str, payload: QueryRequest, service: SessionSvc) -> QueryResponse:
    """Ask a question using every dataset selected in the session (or an allowed subset)."""
    return service.ask(session_id, payload)


@router.get("/{session_id}/messages", response_model=SessionMessagesResponse)
def list_session_messages(session_id: str, service: SessionSvc) -> SessionMessagesResponse:
    """Saved Copilot conversation for the session (oldest first, most recent 200)."""
    return service.messages(session_id)


@router.delete("/{session_id}/messages", status_code=status.HTTP_204_NO_CONTENT)
def clear_session_messages(session_id: str, service: SessionSvc) -> Response:
    """Delete the session's saved Copilot conversation (datasets and selection are kept)."""
    service.clear_messages(session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
