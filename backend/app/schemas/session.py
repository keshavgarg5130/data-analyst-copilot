from datetime import datetime, timezone
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class SessionCreateRequest(BaseModel):
    """Create an analysis session with optional dataset context."""

    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, max_length=200)
    dataset_ids: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    @field_validator("dataset_ids")
    @classmethod
    def dedupe_dataset_ids(cls, value: list[str]) -> list[str]:
        seen: set[str] = set()
        result: list[str] = []
        for item in value:
            if item not in seen:
                seen.add(item)
                result.append(item)
        return result


class SessionUpdateRequest(BaseModel):
    """Update session title and/or dataset context."""

    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, max_length=200)
    dataset_ids: Optional[list[str]] = Field(default=None, max_length=10)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    @field_validator("dataset_ids")
    @classmethod
    def dedupe_dataset_ids(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        seen: set[str] = set()
        result: list[str] = []
        for item in value:
            if item not in seen:
                seen.add(item)
                result.append(item)
        return result


class ChatMessageResponse(BaseModel):
    """Persisted chat message with bounded tool/chart/table artifacts."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    role: Literal["user", "assistant"]
    content: str
    tool_calls: Optional[list[dict[str, Any]]] = None
    tool_results: Optional[list[dict[str, Any]]] = None
    chart_data: Optional[dict[str, Any]] = None
    table_data: Optional[dict[str, Any]] = None
    assumptions: Optional[list[str]] = None
    limitations: Optional[list[str]] = None
    created_at: datetime

    @field_validator("created_at", mode="before")
    @classmethod
    def ensure_utc(cls, value: Any) -> Any:
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class SessionSummaryResponse(BaseModel):
    """Session metadata for listings without full message arrays."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    dataset_ids: list[str]
    message_count: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="before")
    @classmethod
    def ensure_utc(cls, value: Any) -> Any:
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class SessionDetailResponse(BaseModel):
    """Session metadata together with ordered messages."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    dataset_ids: list[str]
    messages: list[ChatMessageResponse]
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="before")
    @classmethod
    def ensure_utc(cls, value: Any) -> Any:
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class SessionListResponse(BaseModel):
    """Paginated session listing response."""

    items: list[SessionSummaryResponse]
    total: int
    limit: int
    offset: int


class MessageCreateRequest(BaseModel):
    """Ask a natural-language analytical question in a session."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=4000)
    dataset_ids: Optional[list[str]] = Field(default=None, max_length=10)

    @field_validator("content")
    @classmethod
    def normalize_content(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Message content must not be blank.")
        return trimmed

    @field_validator("dataset_ids")
    @classmethod
    def dedupe_dataset_ids(cls, value: Optional[list[str]]) -> Optional[list[str]]:
        if value is None:
            return None
        seen: set[str] = set()
        result: list[str] = []
        for item in value:
            if item not in seen:
                seen.add(item)
                result.append(item)
        return result


class MessageExchangeResponse(BaseModel):
    """Result of one user question and the assistant's grounded response."""

    session: SessionDetailResponse
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse


class SessionSqlRequest(BaseModel):
    """Run a direct read-only SQL query against a session dataset."""

    model_config = ConfigDict(extra="forbid")

    sql: str = Field(min_length=1, max_length=10000)
    dataset_id: Optional[str] = None

    @field_validator("sql")
    @classmethod
    def normalize_sql(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("SQL must not be blank.")
        return trimmed


class SessionSqlExecutionResponse(BaseModel):
    """Bounded result of a direct session-scoped SQL execution."""

    session_id: str
    dataset_id: str
    sql: str
    columns: list[str]
    rows: list[dict[str, Any]]
    row_count: int
    truncated: bool
    duration_ms: int
    assumptions: list[str] = Field(default_factory=list)
