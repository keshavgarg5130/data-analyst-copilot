from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models.chat_message import ChatMessage


class MessageRepository:
    """Persistence operations for session chat messages."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, message: ChatMessage) -> ChatMessage:
        """Stage a message in the current unit of work."""
        self._session.add(message)
        return message

    def list_for_session(self, session_id: str) -> list[ChatMessage]:
        """Return all messages for a session in chronological order."""
        statement = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
        )
        return list(self._session.scalars(statement).all())

    def list_recent_for_session(self, session_id: str, limit: int) -> list[ChatMessage]:
        """Return the most recent bounded messages in chronological order."""
        statement = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .limit(limit)
        )
        messages = list(self._session.scalars(statement).all())
        messages.reverse()
        return messages

    def count_for_session(self, session_id: str) -> int:
        """Return total message count for one session."""
        total = self._session.scalar(
            select(func.count())
            .select_from(ChatMessage)
            .where(ChatMessage.session_id == session_id)
        )
        return int(total or 0)
