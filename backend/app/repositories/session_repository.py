from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.db.models.analysis_session import AnalysisSession


class SessionRepository:
    """Persistence operations for analysis sessions."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, analysis_session: AnalysisSession) -> AnalysisSession:
        """Stage a new analysis session in the current unit of work."""
        self._session.add(analysis_session)
        return analysis_session

    def get_by_id(self, session_id: str) -> Optional[AnalysisSession]:
        """Return a session with ordered messages, or None when absent."""
        statement = (
            select(AnalysisSession)
            .options(selectinload(AnalysisSession.messages))
            .where(AnalysisSession.id == session_id)
        )
        return self._session.scalars(statement).first()

    def list_sessions(self, limit: int, offset: int) -> list[AnalysisSession]:
        """Return a bounded page of sessions ordered newest first."""
        statement = (
            select(AnalysisSession)
            .order_by(AnalysisSession.updated_at.desc(), AnalysisSession.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self._session.scalars(statement).all())

    def count(self) -> int:
        """Return total registered session count."""
        total = self._session.scalar(select(func.count()).select_from(AnalysisSession))
        return int(total or 0)

    def delete(self, analysis_session: AnalysisSession) -> None:
        """Stage deletion of a session and its cascaded messages."""
        self._session.delete(analysis_session)
