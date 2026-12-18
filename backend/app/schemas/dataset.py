from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict


class ColumnProfileOut(BaseModel):
    """Per-column profile statistics computed at upload time."""

    name: str
    dtype: str
    kind: Literal["numeric", "temporal", "boolean", "text"]
    null_count: int
    distinct_count: int
    min: Optional[Any] = None
    max: Optional[Any] = None
    mean: Optional[float] = None


class DatasetSummary(BaseModel):
    """Dataset list item."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    original_filename: str
    file_format: str
    file_size_bytes: int
    row_count: int
    column_count: int
    created_at: datetime
    updated_at: datetime


class DatasetDetail(DatasetSummary):
    """Dataset metadata, column profile, and a bounded sample preview."""

    columns: list[ColumnProfileOut]
    sample_rows: list[list[Any]] = []


class DatasetListResponse(BaseModel):
    items: list[DatasetSummary]
    total: int
    limit: int
    offset: int


class ColumnQuality(BaseModel):
    name: str
    dtype: str
    kind: str
    null_count: int
    null_pct: float
    distinct_count: int
    outlier_count: Optional[int] = None
    lower_bound: Optional[float] = None
    upper_bound: Optional[float] = None


class QualityFinding(BaseModel):
    kind: str
    severity: Literal["info", "warning", "critical"]
    column: Optional[str] = None
    count: int
    message: str


class DatasetQualityResponse(BaseModel):
    """Measured data-quality report; every number is computed from the stored data."""

    dataset_id: str
    dataset_name: str
    row_count: int
    column_count: int
    duplicate_row_count: int
    missing_cell_count: int
    missing_cell_pct: float
    columns: list[ColumnQuality]
    findings: list[QualityFinding]
