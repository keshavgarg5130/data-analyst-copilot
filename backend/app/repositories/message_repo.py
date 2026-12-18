from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db.models import AnalysisMessage


class MessageRepository:
    """Persistence for Copilot conversation turns."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def add(self, message: AnalysisMessage) -> AnalysisMessage:
        self._db.add(message)
        return message

    def list_for_session(self, session_id: str, limit: int) -> list[AnalysisMessage]:
        """Most recent ``limit`` messages, returned oldest first."""
        stmt = (
            select(AnalysisMessage)
            .where(AnalysisMessage.session_id == session_id)
            .order_by(AnalysisMessage.created_at.desc(), AnalysisMessage.id.desc())
            .limit(limit)
        )
        return list(reversed(self._db.scalars(stmt).all()))

    def delete_for_session(self, session_id: str) -> None:
        self._db.execute(delete(AnalysisMessage).where(AnalysisMessage.session_id == session_id))
