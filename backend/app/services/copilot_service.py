from datetime import datetime, timedelta, timezone
from time import perf_counter
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.ai.agent.orchestrator import CopilotOrchestrator
from app.ai.providers.base import LLMMessage, LLMProvider
from app.ai.providers.factory import create_llm_provider
from app.ai.tools.registry import ToolContext, ToolRegistry
from app.analytics.analytics_service import AnalyticsService
from app.core.config import Settings
from app.core.exceptions import (
    AppError,
    DatasetAccessError,
    InvalidAnalyticsRequestError,
    SessionNotFoundError,
)
from app.db.models.analysis_session import AnalysisSession
from app.db.models.chat_message import ChatMessage
from app.repositories.dataset_repository import DatasetRepository
from app.repositories.message_repository import MessageRepository
from app.repositories.session_repository import SessionRepository
from app.schemas.session import (
    ChatMessageResponse,
    MessageCreateRequest,
    MessageExchangeResponse,
    SessionDetailResponse,
    SessionSqlExecutionResponse,
    SessionSqlRequest,
)
from app.services.session_service import SessionService


class CopilotService:
    """Coordinates session-bound Copilot turns, persistence, and grounded responses."""

    def __init__(
        self,
        settings: Settings,
        db_session: Session,
        provider: Optional[LLMProvider] = None,
        orchestrator: Optional[CopilotOrchestrator] = None,
    ) -> None:
        self._settings = settings
        self._db_session = db_session
        self._provider = provider
        self._orchestrator = orchestrator
        self._sessions = SessionRepository(db_session)
        self._messages = MessageRepository(db_session)
        self._datasets = DatasetRepository(db_session)
        self._session_service = SessionService(settings, db_session)


    @staticmethod
    def _dataset_summaries(
        analytics_service: AnalyticsService, dataset_ids: list[str]
    ) -> list[dict[str, Any]]:
        """Schema metadata for each attached dataset; missing ones are left to tool errors."""
        summaries: list[dict[str, Any]] = []
        for dataset_id in dataset_ids:
            try:
                summaries.append(analytics_service.get_schema(dataset_id))
            except AppError:
                continue
        return summaries
    def send_message(
        self, session_id: str, request: MessageCreateRequest
    ) -> MessageExchangeResponse:
        """Run one grounded Copilot turn and persist both messages atomically."""
        analysis_session: Optional[AnalysisSession] = self._sessions.get_by_id(session_id)
        if analysis_session is None:
            raise SessionNotFoundError(session_id)

        effective_dataset_ids = list(analysis_session.dataset_ids or [])
        if request.dataset_ids is not None:
            effective_dataset_ids = self._session_service.validate_dataset_ids(request.dataset_ids)

        history_messages = self._messages.list_recent_for_session(
            session_id, self._settings.max_context_messages
        )
        history = [
            LLMMessage(
                role="user" if message.role == "user" else "assistant",
                content=message.content,
            )
            for message in history_messages
            if message.role in ("user", "assistant")
        ]

        provider = self._provider or create_llm_provider(self._settings)
        orchestrator = self._orchestrator or CopilotOrchestrator(
            settings=self._settings,
            provider=provider,
            tool_registry=ToolRegistry(),
        )
        analytics_service = AnalyticsService(self._settings, self._db_session)
        context = ToolContext(
            dataset_ids=effective_dataset_ids,
            active_dataset_id=effective_dataset_ids[0] if effective_dataset_ids else None,
            # Describe every attached dataset to the model, not just the first one.
            dataset_summaries=self._dataset_summaries(analytics_service, effective_dataset_ids),
            analytics_service=analytics_service,
        )

        result = orchestrator.run(
            question=request.content,
            history=history,
            context=context,
        )

        now = datetime.now(timezone.utc)
        user_message = ChatMessage(
            session_id=session_id,
            role="user",
            content=request.content,
            created_at=now,
            updated_at=now,
        )
        assistant_message = ChatMessage(
            session_id=session_id,
            role="assistant",
            content=result.answer,
            tool_calls=result.tool_calls or None,
            tool_results=result.tool_results or None,
            chart_data=result.chart_data,
            table_data=result.table_data,
            assumptions=result.assumptions or None,
            limitations=result.limitations or None,
            created_at=now + timedelta(microseconds=1),
            updated_at=now + timedelta(microseconds=1),
        )
        try:
            if request.dataset_ids is not None:
                analysis_session.dataset_ids = effective_dataset_ids
            analysis_session.updated_at = now
            analysis_session.messages.append(user_message)
            analysis_session.messages.append(assistant_message)
            self._db_session.commit()
            self._db_session.refresh(user_message)
            self._db_session.refresh(assistant_message)
            refreshed_session = self._sessions.get_by_id(session_id)
            if refreshed_session is None:
                raise SessionNotFoundError(session_id)
        except Exception:
            self._db_session.rollback()
            raise

        return MessageExchangeResponse(
            session=SessionDetailResponse.model_validate(refreshed_session),
            user_message=ChatMessageResponse.model_validate(user_message),
            assistant_message=ChatMessageResponse.model_validate(assistant_message),
        )

    def execute_sql(
        self, session_id: str, request: SessionSqlRequest
    ) -> SessionSqlExecutionResponse:
        """Execute direct read-only SQL only over datasets authorized in the session."""
        analysis_session: Optional[AnalysisSession] = self._sessions.get_by_id(session_id)
        if analysis_session is None:
            raise SessionNotFoundError(session_id)

        authorized_dataset_ids = list(analysis_session.dataset_ids or [])
        if request.dataset_id is not None:
            if request.dataset_id not in authorized_dataset_ids:
                raise DatasetAccessError(request.dataset_id)
            dataset_id = request.dataset_id
        elif authorized_dataset_ids:
            dataset_id = authorized_dataset_ids[0]
        else:
            raise InvalidAnalyticsRequestError(
                "No dataset is attached to this session. Attach a dataset before running SQL.",
                code="NO_DATASET_CONTEXT",
            )

        analytics = AnalyticsService(self._settings, self._db_session)
        started = perf_counter()
        result = analytics.execute_readonly_sql(dataset_id, request.sql)
        duration_ms = max(0, int(round((perf_counter() - started) * 1000)))
        return SessionSqlExecutionResponse(
            session_id=session_id,
            dataset_id=dataset_id,
            sql=request.sql,
            columns=list(result.get("columns", [])),
            rows=list(result.get("rows", [])),
            row_count=int(result.get("row_count", 0)),
            truncated=bool(result.get("truncated", False)),
            duration_ms=duration_ms,
            assumptions=[str(item) for item in result.get("assumptions", [])],
        )
