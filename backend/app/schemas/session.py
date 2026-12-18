from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.chart import ChartResponse


def _dedupe(ids: list[str]) -> list[str]:
    seen: list[str] = []
    for item in ids:
        if item not in seen:
            seen.append(item)
    return seen


class SessionDatasetsUpdate(BaseModel):
    """Replace the session's selected datasets and active dataset."""

    model_config = ConfigDict(extra="forbid")

    dataset_ids: list[str] = Field(default_factory=list, max_length=50)
    active_dataset_id: Optional[str] = None

    @field_validator("dataset_ids")
    @classmethod
    def dedupe(cls, value: list[str]) -> list[str]:
        return _dedupe(value)


class SessionCreate(SessionDatasetsUpdate):
    title: str = Field(default="Analysis workspace", min_length=1, max_length=255)


class SessionResponse(BaseModel):
    id: str
    title: str
    dataset_ids: list[str]
    active_dataset_id: Optional[str]
    created_at: datetime
    updated_at: datetime


class SessionListResponse(BaseModel):
    items: list[SessionResponse]
    total: int
    limit: int
    offset: int


class QueryRequest(BaseModel):
    """Natural-language question; optional ``dataset_ids`` must be a subset of the session's."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=2000)
    dataset_ids: Optional[list[str]] = Field(default=None, max_length=50)

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("question must not be blank")
        return stripped


class ResultColumn(BaseModel):
    name: str
    dtype: str


class QueryResponse(BaseModel):
    """Grounded Copilot answer plus the SQL, result table and chart it produced."""

    message_id: str
    answer: str
    model: str
    dataset_ids: list[str]
    active_dataset_id: Optional[str]
    steps: int
    sql: Optional[str] = None
    columns: Optional[list[ResultColumn]] = None
    rows: Optional[list[list[Any]]] = None
    row_count: Optional[int] = None
    truncated: bool = False
    chart: Optional[ChartResponse] = None
    # Pinnable spec for the chart: {"dataset_id": ..., **ChartRequest}.
    chart_spec: Optional[dict[str, Any]] = None


class SessionMessage(BaseModel):
    id: str
    role: str
    content: str
    dataset_ids: list[str] = []
    sql: Optional[str] = None
    columns: Optional[list[ResultColumn]] = None
    rows: Optional[list[list[Any]]] = None
    truncated: bool = False
    chart: Optional[ChartResponse] = None
    chart_spec: Optional[dict[str, Any]] = None
    created_at: datetime


class SessionMessagesResponse(BaseModel):
    items: list[SessionMessage]
