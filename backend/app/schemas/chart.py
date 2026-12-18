from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

ChartType = Literal["bar", "line", "pie", "scatter", "histogram"]
AggregationName = Literal["sum", "avg", "count", "min", "max", "ratio"]
TimeGrainName = Literal["day", "week", "month", "quarter", "year"]


class ChartRequest(BaseModel):
    """Declarative chart specification; columns are validated against the dataset profile."""

    model_config = ConfigDict(extra="forbid")

    chart_type: ChartType
    x_field: str = Field(min_length=1, max_length=255)
    y_field: Optional[str] = Field(default=None, max_length=255)
    denominator_field: Optional[str] = Field(default=None, max_length=255)
    aggregation: AggregationName = "sum"
    time_grain: Optional[TimeGrainName] = None
    bins: int = Field(default=20, ge=2, le=100)
    limit: int = Field(default=20, ge=1, le=500)
    title: Optional[str] = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def check_fields(self) -> "ChartRequest":
        if self.chart_type == "scatter" and not self.y_field:
            raise ValueError("scatter charts require y_field")
        if self.aggregation == "ratio" and not (self.y_field and self.denominator_field):
            raise ValueError("ratio aggregation requires y_field and denominator_field")
        if self.aggregation not in ("count", "ratio") and self.chart_type in (
            "bar", "line", "pie"
        ) and not self.y_field:
            raise ValueError(f"{self.aggregation} aggregation requires y_field")
        return self


class ChartPoint(BaseModel):
    x: Any
    y: Optional[float] = None


class ChartResponse(BaseModel):
    """Computed chart data ready for rendering."""

    chart_type: ChartType
    title: str
    dataset_id: str
    dataset_name: str
    x_field: str
    y_field: Optional[str] = None
    x_label: str
    y_label: str
    data: list[ChartPoint]
    truncated: bool = False
    spec: ChartRequest
    rationale: Optional[str] = None


class ChartSuggestionsResponse(BaseModel):
    dataset_id: str
    dataset_name: str
    charts: list[ChartResponse]
