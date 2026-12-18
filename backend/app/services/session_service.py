import uuid
from collections.abc import Sequence
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import DatasetNotFoundError, SessionNotFoundError
from app.db.models.analysis_session import AnalysisSession
from app.repositories.dataset_repository import DatasetRepository
from app.repositories.message_repository import MessageRepository
from app.repositories.session_repository import SessionRepository
from app.schemas.session import (
    SessionCreateRequest,
    SessionDetailResponse,
    SessionListResponse,
    SessionSummaryResponse,
    SessionUpdateRequest,
)

_DEFAULT_SESSION_TITLE = "New analysis"


class SessionService:
    """Use-case orchestration for analysis session CRUD and dataset context."""

    def __init__(self, settings: Settings, db_session: Session) -> None:
        self._settings = settings
        self._db_session = db_session
        self._sessions = SessionRepository(db_session)
        self._messages = MessageRepository(db_session)
        self._datasets = DatasetRepository(db_session)

    def validate_dataset_ids(self, dataset_ids: Sequence[str]) -> list[str]:
        """Ensure every referenced dataset exists before binding it to a session."""
        validated: list[str] = []
        for dataset_id in dataset_ids:
            dataset = self._datasets.get_by_id(dataset_id)
            if dataset is None:
                raise DatasetNotFoundError(dataset_id)
            validated.append(dataset.id)
        return validated

    def create_session(self, request: SessionCreateRequest) -> SessionDetailResponse:
        """Create a session bound to existing datasets."""
        dataset_ids = self.validate_dataset_ids(request.dataset_ids)
        analysis_session = AnalysisSession(
            id=str(uuid.uuid4()),
            title=request.title or _DEFAULT_SESSION_TITLE,
            dataset_ids=dataset_ids,
        )
        self._sessions.add(analysis_session)
        try:
            self._db_session.commit()
            self._db_session.refresh(analysis_session)
        except Exception:
            self._db_session.rollback()
            raise
        return SessionDetailResponse.model_validate(analysis_session)

    def list_sessions(self, limit: int, offset: int) -> SessionListResponse:
        """Return bounded session summaries with message counts."""
        sessions = self._sessions.list_sessions(limit=limit, offset=offset)
        items = [
            SessionSummaryResponse(
                id=session.id,
                title=session.title,
                dataset_ids=list(session.dataset_ids or []),
                message_count=self._messages.count_for_session(session.id),
                created_at=session.created_at,
                updated_at=session.updated_at,
            )
            for session in sessions
        ]
        return SessionListResponse(
            items=items,
            total=self._sessions.count(),
            limit=limit,
            offset=offset,
        )

    def get_session(self, session_id: str) -> SessionDetailResponse:
        """Return full session detail or raise a not-found error."""
        analysis_session = self._get_session_or_raise(session_id)
        return SessionDetailResponse.model_validate(analysis_session)

    def update_session(
        self, session_id: str, request: SessionUpdateRequest
    ) -> SessionDetailResponse:
        """Update title and/or dataset context for an existing session."""
        analysis_session = self._get_session_or_raise(session_id)
        try:
            if request.title is not None:
                analysis_session.title = request.title
            if request.dataset_ids is not None:
                analysis_session.dataset_ids = self.validate_dataset_ids(request.dataset_ids)
            self._db_session.commit()
            self._db_session.refresh(analysis_session)
        except Exception:
            self._db_session.rollback()
            raise
        refreshed = self._get_session_or_raise(session_id)
        return SessionDetailResponse.model_validate(refreshed)

    def delete_session(self, session_id: str) -> None:
        """Delete a session and its messages."""
        analysis_session = self._get_session_or_raise(session_id)
        try:
            self._sessions.delete(analysis_session)
            self._db_session.commit()
        except Exception:
            self._db_session.rollback()
            raise

    def _get_session_or_raise(self, session_id: str) -> AnalysisSession:
        analysis_session: Optional[AnalysisSession] = self._sessions.get_by_id(session_id)
        if analysis_session is None:
            raise SessionNotFoundError(session_id)
        return analysis_session
