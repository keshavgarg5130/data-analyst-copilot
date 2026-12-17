import uuid
from typing import TYPE_CHECKING, Any, Optional

from sqlalchemy import JSON, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.db.models.analysis_session import AnalysisSession


class ChatMessage(Base, TimestampMixin):
    """Persisted user or assistant message in an analysis session."""

    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("analysis_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls: Mapped[Optional[list[dict[str, Any]]]] = mapped_column(JSON, nullable=True)
    tool_results: Mapped[Optional[list[dict[str, Any]]]] = mapped_column(JSON, nullable=True)
    chart_data: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    table_data: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    assumptions: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)
    limitations: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)

    session: Mapped["AnalysisSession"] = relationship(back_populates="messages")
