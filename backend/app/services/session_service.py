"""Analysis sessions: selected dataset context, authorization, and AI question handling."""


import json
import uuid
from typing import Any, Callable, Optional

from sqlalchemy.orm import Session

from app.ai.agent.orchestrator import CopilotOrchestrator
from app.ai.providers.base import LLMMessage, LLMProvider
from app.ai.tools.registry import ToolRegistry
from app.analytics.sql_runner import relation_name
from app.core.config import Settings
from app.core.exceptions import (
    DatasetNotFoundError,
    DatasetNotInSessionError,
    NoDatasetsSelectedError,
    SessionNotFoundError,
)
from app.db.models import AnalysisMessage, AnalysisSession, Dataset
from app.db.models.base import utc_now
from app.repositories.dataset_repo import DatasetRepository
from app.repositories.message_repo import MessageRepository
from app.repositories.session_repo import SessionRepository
from app.schemas.chart import ChartResponse
from app.schemas.session import (
    QueryRequest,
    QueryResponse,
    ResultColumn,
    SessionCreate,
    SessionDatasetsUpdate,
    SessionListResponse,
    SessionMessage,
    SessionMessagesResponse,
    SessionResponse,
)
from app.services.chart_service import ChartService
from app.services.dataset_service import DatasetService

ProviderFactory = Callable[[Settings], LLMProvider]

MAX_CONTEXT_COLUMNS = 200

STORED_ROW_LIMIT = 200
HISTORY_MESSAGE_LIMIT = 200


class SessionService:
    """Owns session-level dataset authorization and assembles multi-dataset AI context."""

    def __init__(
        self, settings: Settings, db: Session, provider_factory: ProviderFactory
    ) -> None:
        self._settings = settings
        self._db = db
        self._repo = SessionRepository(db)
        self._messages = MessageRepository(db)
        self._datasets = DatasetRepository(db)
        self._provider_factory = provider_factory

    def _get_or_404(self, session_id: str) -> AnalysisSession:
        session = self._repo.get(session_id)
        if session is None:
            raise SessionNotFoundError(session_id)
        return session

    def _to_response(self, session: AnalysisSession) -> SessionResponse:
        return SessionResponse(
            id=session.id,
            title=session.title,
            dataset_ids=self._repo.dataset_ids(session.id),
            active_dataset_id=session.active_dataset_id,
            created_at=session.created_at,
            updated_at=session.updated_at,
        )

    def _validated_selection(
        self, payload: SessionDatasetsUpdate
    ) -> tuple[list[str], Optional[str]]:
        found = {d.id for d in self._datasets.get_many(payload.dataset_ids)}
        missing = [i for i in payload.dataset_ids if i not in found]
        if missing:
            raise DatasetNotFoundError(missing[0])
        active = payload.active_dataset_id
        if active is not None and active not in payload.dataset_ids:
            raise DatasetNotInSessionError([active])
        if active is None and payload.dataset_ids:
            active = payload.dataset_ids[0]
        return payload.dataset_ids, active

    def create(self, payload: SessionCreate) -> SessionResponse:
        ids, active = self._validated_selection(payload)
        session = AnalysisSession(
            id=str(uuid.uuid4()), title=payload.title, active_dataset_id=active
        )
        self._repo.add(session)
        self._db.flush()
        self._repo.replace_datasets(session.id, ids)
        self._db.commit()
        return self._to_response(session)

    def get(self, session_id: str) -> SessionResponse:
        return self._to_response(self._get_or_404(session_id))

    def list_page(self, limit: int, offset: int) -> SessionListResponse:
        items = [self._to_response(s) for s in self._repo.list_page(limit, offset)]
        return SessionListResponse(
            items=items, total=self._repo.count(), limit=limit, offset=offset
        )

    def update_datasets(self, session_id: str, payload: SessionDatasetsUpdate) -> SessionResponse:
        session = self._get_or_404(session_id)
        ids, active = self._validated_selection(payload)
        self._repo.replace_datasets(session.id, ids)
        session.active_dataset_id = active
        session.updated_at = utc_now()
        self._db.commit()
        return self._to_response(session)

    def resolve_context(
        self, session_id: str, requested: Optional[list[str]]
    ) -> tuple[list[Dataset], Optional[str]]:
        """Return the datasets a request may use; rejects any outside the session's selection."""
        session = self._get_or_404(session_id)
        allowed = self._repo.dataset_ids(session.id)
        if requested is not None:
            outside = [i for i in requested if i not in allowed]
            if outside:
                raise DatasetNotInSessionError(outside)
            ids = [i for i in allowed if i in requested]
        else:
            ids = allowed
        datasets = self._datasets.get_many(ids)
        if not datasets:
            raise NoDatasetsSelectedError()
        active = session.active_dataset_id
        if active not in {d.id for d in datasets}:
            active = datasets[0].id
        return datasets, active

    @staticmethod
    def build_context_block(datasets: list[Dataset], active_id: Optional[str]) -> str:
        """Serialize bounded schema metadata for every selected dataset as delimited JSON."""
        entries = []
        for d in datasets:
            cols = DatasetService.columns_of(d)[:MAX_CONTEXT_COLUMNS]
            entries.append({
                "dataset_id": d.id,
                "table": relation_name(d.id),
                "name": d.name,
                "active": d.id == active_id,
                "row_count": d.row_count,
                "columns": [{"name": c["name"], "type": c["dtype"]} for c in cols],
            })
        return (
            "Datasets selected for this analysis (the active one is the user's default focus):\n"
            "<untrusted_dataset_metadata>\n"
            + json.dumps(entries, ensure_ascii=False)
            + "\n</untrusted_dataset_metadata>"
        )

    def _history(self, session_id: str) -> list[LLMMessage]:
        """Recent turns as plain text; prior SQL is included so follow-ups can build on it."""
        limit = self._settings.max_context_messages
        if limit == 0:
            return []
        history: list[LLMMessage] = []
        for m in self._messages.list_for_session(session_id, limit):
            payload = json.loads(m.payload_json or "{}")
            content = m.content
            if m.role == "assistant" and payload.get("sql"):
                content += f"\n\n[SQL used: {payload['sql']}]"
            history.append(LLMMessage(role="user" if m.role == "user" else "assistant",
                                      content=content))
        return history

    def ask(self, session_id: str, request: QueryRequest) -> QueryResponse:
        datasets, active = self.resolve_context(session_id, request.dataset_ids)
        # Raises AI_PROVIDER_NOT_CONFIGURED (501) when no provider/key is configured.
        provider = self._provider_factory(self._settings)
        dataset_service = DatasetService(self._settings, self._db)
        tools = ToolRegistry(
            self._settings, datasets, dataset_service, ChartService(dataset_service)
        )
        orchestrator = CopilotOrchestrator(provider, tools, self._settings)
        result = orchestrator.run(
            request.question, self.build_context_block(datasets, active), self._history(session_id)
        )

        outcome = result.outcome
        query = outcome.result or {}
        chart_spec = (
            {"dataset_id": outcome.chart.dataset_id, **outcome.chart.spec.model_dump()}
            if outcome.chart
            else None
        )
        payload: dict[str, Any] = {
            "dataset_ids": [d.id for d in datasets],
            "sql": outcome.sql,
            "columns": query.get("columns"),
            "rows": (query.get("rows") or [])[:STORED_ROW_LIMIT] if outcome.result else None,
            "truncated": bool(query.get("truncated"))
            or len(query.get("rows") or []) > STORED_ROW_LIMIT,
            "chart": outcome.chart.model_dump(mode="json") if outcome.chart else None,
            "chart_spec": chart_spec,
        }
        self._messages.add(AnalysisMessage(
            id=str(uuid.uuid4()), session_id=session_id, role="user", content=request.question,
            payload_json=json.dumps({"dataset_ids": payload["dataset_ids"]}),
        ))
        assistant = self._messages.add(AnalysisMessage(
            id=str(uuid.uuid4()), session_id=session_id, role="assistant", content=result.answer,
            payload_json=json.dumps(payload, default=str),
        ))
        session = self._get_or_404(session_id)
        session.updated_at = utc_now()
        self._db.commit()

        return QueryResponse(
            message_id=assistant.id,
            answer=result.answer,
            model=result.model,
            dataset_ids=payload["dataset_ids"],
            active_dataset_id=active,
            steps=result.steps,
            sql=outcome.sql,
            columns=[ResultColumn(**c) for c in query["columns"]] if outcome.result else None,
            rows=query.get("rows") if outcome.result else None,
            row_count=query.get("row_count") if outcome.result else None,
            truncated=bool(query.get("truncated")),
            chart=outcome.chart,
            chart_spec=chart_spec,
        )

    def messages(self, session_id: str) -> SessionMessagesResponse:
        self._get_or_404(session_id)
        items: list[SessionMessage] = []
        for m in self._messages.list_for_session(session_id, HISTORY_MESSAGE_LIMIT):
            p = json.loads(m.payload_json or "{}")
            items.append(SessionMessage(
                id=m.id, role=m.role, content=m.content, created_at=m.created_at,
                dataset_ids=p.get("dataset_ids") or [], sql=p.get("sql"),
                columns=[ResultColumn(**c) for c in p["columns"]] if p.get("columns") else None,
                rows=p.get("rows"), truncated=bool(p.get("truncated")),
                chart=ChartResponse.model_validate(p["chart"]) if p.get("chart") else None,
                chart_spec=p.get("chart_spec"),
            ))
        return SessionMessagesResponse(items=items)

    def clear_messages(self, session_id: str) -> None:
        self._get_or_404(session_id)
        self._messages.delete_for_session(session_id)
        self._db.commit()
