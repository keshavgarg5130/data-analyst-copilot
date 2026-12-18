from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.dataset import DatasetColumn, DatasetProfile

AggregationOperation = Literal["count", "sum", "avg", "min", "max", "median"]
FilterOperator = Literal[
    "=",
    "!=",
    ">",
    ">=",
    "<",
    "<=",
    "contains",
    "not_contains",
    "is_null",
    "is_not_null",
]
DateGrain = Literal["day", "week", "month", "quarter", "year"]
ChartType = Literal["bar", "line", "pie", "scatter", "histogram"]
ChartSort = Literal["asc", "desc", "none"]
AnomalyMethod = Literal["iqr", "zscore", "missing", "category_frequency"]
FilterScalar = Union[str, int, float, bool]


class FilterCondition(BaseModel):
    """Safe structured predicate applied with bound parameters."""

    model_config = ConfigDict(extra="forbid")

    column: str = Field(min_length=1, max_length=128)
    operator: FilterOperator
    value: Optional[FilterScalar] = None


class AggregationMetric(BaseModel):
    """One metric to compute in an aggregate analysis."""

    model_config = ConfigDict(extra="forbid")

    column: Optional[str] = Field(default=None, max_length=128)
    operation: AggregationOperation = "count"
    output_name: Optional[str] = Field(default=None, max_length=64)


class GetDatasetSchemaRequest(BaseModel):
    """Input for get_dataset_schema tool."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None


class GetDatasetProfileRequest(BaseModel):
    """Input for get_dataset_profile tool."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None


class GetSampleRowsRequest(BaseModel):
    """Input for bounded sample row previews."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None
    columns: Optional[list[str]] = Field(default=None, max_length=30)
    limit: int = Field(default=5, ge=1, le=20)


class AggregateDataRequest(BaseModel):
    """Input for safe parameterized aggregation."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None
    group_by: list[str] = Field(default_factory=list, max_length=3)
    metrics: list[AggregationMetric] = Field(
        default_factory=lambda: [AggregationMetric(operation="count")],
        min_length=1,
        max_length=6,
    )
    filters: list[FilterCondition] = Field(default_factory=list, max_length=10)
    date_column: Optional[str] = Field(default=None, max_length=128)
    date_grain: Optional[DateGrain] = None
    order_by: Optional[str] = Field(default=None, max_length=128)
    order_direction: Literal["asc", "desc"] = "desc"
    limit: int = Field(default=20, ge=1, le=100)


class CompareDatasetsRequest(BaseModel):
    """Input for multi-dataset comparison."""

    model_config = ConfigDict(extra="forbid")

    dataset_ids: list[str] = Field(min_length=2, max_length=5)
    metric: AggregationOperation = "count"
    column: Optional[str] = Field(default=None, max_length=128)
    group_by: Optional[str] = Field(default=None, max_length=128)
    date_column: Optional[str] = Field(default=None, max_length=128)
    date_grain: Optional[DateGrain] = None
    filters: list[FilterCondition] = Field(default_factory=list, max_length=10)
    limit: int = Field(default=30, ge=1, le=100)


class DetectAnomaliesRequest(BaseModel):
    """Input for anomaly detection on numeric, missing, and categorical signals."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None
    columns: Optional[list[str]] = Field(default=None, max_length=30)
    methods: Optional[list[AnomalyMethod]] = Field(default=None, max_length=4)
    iqr_multiplier: float = Field(default=1.5, ge=0.5, le=5.0)
    zscore_threshold: float = Field(default=3.0, ge=1.0, le=10.0)
    rare_category_ratio: float = Field(default=0.05, ge=0.001, le=0.5)
    limit: int = Field(default=5, ge=1, le=20)


class GenerateChartDataRequest(BaseModel):
    """Input for structured chart data generation."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None
    chart_type: ChartType = "bar"
    title: str = Field(min_length=1, max_length=120)
    x_column: str = Field(min_length=1, max_length=128)
    y_column: Optional[str] = Field(default=None, max_length=128)
    aggregation: Optional[AggregationOperation] = None
    date_grain: Optional[DateGrain] = None
    filters: list[FilterCondition] = Field(default_factory=list, max_length=10)
    limit: int = Field(default=20, ge=1, le=50)
    bins: int = Field(default=10, ge=2, le=50)
    sort: ChartSort = "none"


class ExecuteReadonlySqlRequest(BaseModel):
    """Input for validated read-only SQL execution."""

    model_config = ConfigDict(extra="forbid")

    dataset_id: Optional[str] = None
    sql: str = Field(min_length=1, max_length=10000)


class DatasetSchemaResponse(BaseModel):
    """Schema metadata response for one dataset."""

    dataset_id: str
    filename: str
    relation_name: str
    row_count: int
    column_count: int
    columns: list[DatasetColumn]


class DatasetSampleResponse(BaseModel):
    """Bounded preview of the first rows of one dataset."""

    dataset_id: str
    columns: list[str]
    rows: list[dict[str, Any]]
    row_count: int
    truncated: bool


class DatasetProfileResponse(BaseModel):
    """Profile response for one dataset."""

    dataset_id: str
    filename: str
    row_count: int
    column_count: int
    profile: DatasetProfile


class DatasetAnalyzeRequest(BaseModel):
    """Direct analytics request for one dataset."""

    model_config = ConfigDict(extra="forbid")

    analysis_type: Literal["aggregate", "anomalies", "chart"]
    parameters: dict[str, Any] = Field(default_factory=dict)


class DatasetAnalyzeResponse(BaseModel):
    """Result of direct dataset analytics."""

    dataset_id: str
    analysis_type: str
    result: dict[str, Any]


class ToolExecutionSummary(BaseModel):
    """Bounded tool execution record attached to an assistant message."""

    name: str
    status: Literal["success", "error"]
    summary: str
    error_code: Optional[str] = None
    error_message: Optional[str] = None
