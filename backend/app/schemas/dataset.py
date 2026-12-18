from datetime import datetime, timezone
from typing import Any, Optional, Union

from pydantic import BaseModel, ConfigDict, field_validator

JsonScalar = Optional[Union[str, int, float, bool]]


class DatasetColumn(BaseModel):
    """Column name and inferred type metadata."""

    name: str
    dtype: str
    semantic_type: str


class NumericStats(BaseModel):
    """Numeric summary statistics for a profiled column."""

    min: Optional[float] = None
    max: Optional[float] = None
    mean: Optional[float] = None
    median: Optional[float] = None
    std: Optional[float] = None


class TopValue(BaseModel):
    """Most frequent categorical value and its occurrence count."""

    value: JsonScalar = None
    count: int


class CategoricalStats(BaseModel):
    """Categorical unique count and top values."""

    unique_count: int
    top_values: list[TopValue]


class ColumnProfile(BaseModel):
    """Profile statistics for one dataset column."""

    name: str
    dtype: str
    semantic_type: str
    missing_count: int
    missing_percentage: float
    unique_count: int
    date_like: bool = False
    numeric_stats: Optional[NumericStats] = None
    categorical_stats: Optional[CategoricalStats] = None


class DatasetProfile(BaseModel):
    """Dataset-level profile and per-column summaries."""

    row_count: int
    column_count: int
    duplicate_row_count: int
    columns: list[ColumnProfile]


class DatasetSummaryResponse(BaseModel):
    """Dataset metadata returned in list responses."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    file_size: int
    row_count: int
    column_count: int
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="before")
    @classmethod
    def ensure_utc(cls, value: Any) -> Any:
        """Treat naive SQLite timestamps as UTC so API output is consistent."""
        if isinstance(value, datetime) and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class DatasetDetailResponse(DatasetSummaryResponse):
    """Dataset metadata together with inferred schema and profiling results."""

    columns: list[DatasetColumn]
    profile: DatasetProfile


class DatasetListResponse(BaseModel):
    """Paginated dataset listing response."""

    items: list[DatasetSummaryResponse]
    total: int
    limit: int
    offset: int
