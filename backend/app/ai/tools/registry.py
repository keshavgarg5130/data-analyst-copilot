"""Static allowlist of tools the Copilot model may call (ADR-0005).

Every tool validates its arguments with Pydantic, is restricted to the datasets selected in
the session, and returns bounded JSON. Tool failures are returned to the model as errors
rather than raised, so it can correct itself within the step budget.
"""

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Literal, Optional

import duckdb
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.ai.providers.base import LLMToolSpec
from app.analytics.engine import VIEW_NAME, open_dataset, quote_ident, to_json_value
from app.analytics.sql_runner import QueryTimeoutError, relation_name, run_query, sandbox
from app.analytics.sql_safety import UnsafeQueryError, validate_readonly_sql
from app.core.config import Settings
from app.core.exceptions import AppError
from app.db.models import Dataset
from app.schemas.chart import ChartRequest, ChartResponse
from app.services.chart_service import ChartService
from app.services.dataset_service import DatasetService


class ToolError(Exception):
    """Recoverable tool failure reported back to the model."""


class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SchemaArgs(_Args):
    dataset_id: str


class ProfileColumnArgs(_Args):
    dataset_id: str
    column_name: str = Field(min_length=1, max_length=255)
    top_k: int = Field(default=10, ge=1, le=20)


class SampleRowsArgs(_Args):
    dataset_id: str
    columns: Optional[list[str]] = Field(default=None, max_length=30)
    limit: int = Field(default=5, ge=1, le=20)


class SqlArgs(_Args):
    sql: str = Field(min_length=1, max_length=10000)


class ChartArgs(_Args):
    dataset_id: str
    chart_type: Literal["bar", "line", "pie", "scatter", "histogram"]
    x_field: str
    y_field: Optional[str] = None
    aggregation: Literal["sum", "avg", "count", "min", "max"] = "sum"
    time_grain: Optional[Literal["day", "week", "month", "quarter", "year"]] = None
    title: Optional[str] = Field(default=None, max_length=200)


def _schema(model: type[BaseModel], descriptions: dict[str, str]) -> dict[str, Any]:
    schema = model.model_json_schema()
    schema.pop("title", None)
    for name, prop in schema.get("properties", {}).items():
        prop.pop("title", None)
        if name in descriptions:
            prop["description"] = descriptions[name]
    return schema


DATASET_ID_DOC = "dataset_id from the metadata block"

TOOL_SPECS: list[LLMToolSpec] = [
    LLMToolSpec(
        name="get_dataset_schema",
        description="Columns, types, null and distinct counts and table name for one dataset.",
        parameters=_schema(SchemaArgs, {"dataset_id": DATASET_ID_DOC}),
    ),
    LLMToolSpec(
        name="profile_column",
        description="Summary statistics for one column: min/max/mean/median/stddev for numbers, "
        "or the most frequent values with counts for other types.",
        parameters=_schema(ProfileColumnArgs, {"dataset_id": DATASET_ID_DOC}),
    ),
    LLMToolSpec(
        name="sample_rows",
        description="A few example rows (max 20) to inspect value formats.",
        parameters=_schema(SampleRowsArgs, {"dataset_id": DATASET_ID_DOC}),
    ),
    LLMToolSpec(
        name="run_readonly_sql",
        description="Run one read-only DuckDB SELECT/WITH query over the dataset tables "
        "(ds_...). Returns columns, a preview of rows and whether results were truncated.",
        parameters=_schema(SqlArgs, {"sql": "A single SELECT or WITH ... SELECT statement"}),
    ),
    LLMToolSpec(
        name="create_chart",
        description="Create a chart computed from one dataset's columns for the user to see. "
        "line needs a date column as x_field with time_grain; scatter/histogram need numeric "
        "columns; bar/pie group by x_field and aggregate y_field (or count rows).",
        parameters=_schema(ChartArgs, {"dataset_id": DATASET_ID_DOC}),
    ),
]


@dataclass
class ToolOutcome:
    """Artifacts collected across tool calls for the API response."""

    sql: Optional[str] = None
    result: Optional[dict[str, Any]] = None
    chart: Optional[ChartResponse] = None
    sql_attempts: int = 0
    calls: list[str] = field(default_factory=list)


class ToolRegistry:
    """Executes allowlisted tools scoped to the session's selected datasets."""

    def __init__(
        self,
        settings: Settings,
        datasets: list[Dataset],
        dataset_service: DatasetService,
        chart_service: ChartService,
    ) -> None:
        self._settings = settings
        self._datasets = {d.id: d for d in datasets}
        self._dataset_service = dataset_service
        self._chart_service = chart_service
        self.outcome = ToolOutcome()
        self._handlers: dict[str, tuple[type[_Args], Callable[[Any], dict[str, Any]]]] = {
            "get_dataset_schema": (SchemaArgs, self._get_schema),
            "profile_column": (ProfileColumnArgs, self._profile_column),
            "sample_rows": (SampleRowsArgs, self._sample_rows),
            "run_readonly_sql": (SqlArgs, self._run_sql),
            "create_chart": (ChartArgs, self._create_chart),
        }

    @property
    def specs(self) -> list[LLMToolSpec]:
        return TOOL_SPECS

    def execute(self, name: str, arguments: dict[str, Any]) -> str:
        """Run one tool call and return a bounded JSON string for the model."""
        self.outcome.calls.append(name)
        handler = self._handlers.get(name)
        if handler is None:
            return self._encode({"error": f"Unknown tool '{name}'."})
        model, fn = handler
        try:
            args = model.model_validate(arguments)
            return self._encode(fn(args))
        except ValidationError as exc:
            errors = [f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()]
            return self._encode({"error": "Invalid arguments", "details": errors[:5]})
        except ToolError as exc:
            return self._encode({"error": str(exc)})
        except AppError as exc:
            return self._encode({"error": exc.message})

    # ---- helpers ---------------------------------------------------------
    def _encode(self, payload: dict[str, Any]) -> str:
        text = json.dumps(payload, ensure_ascii=False, default=str)
        limit = self._settings.max_tool_output_chars
        if len(text) > limit:
            text = text[:limit] + '..."[output truncated]"'
        return text

    def _dataset(self, dataset_id: str) -> Dataset:
        dataset = self._datasets.get(dataset_id)
        if dataset is None:
            raise ToolError(
                f"Dataset '{dataset_id}' is not selected in this session. "
                f"Available: {', '.join(self._datasets)}."
            )
        return dataset

    def _columns(self, dataset: Dataset) -> dict[str, Any]:
        return {c["name"]: c for c in DatasetService.columns_of(dataset)}

    def _path(self, dataset: Dataset) -> Path:
        return self._dataset_service.parquet_path(dataset)

    # ---- tools -----------------------------------------------------------
    def _get_schema(self, args: SchemaArgs) -> dict[str, Any]:
        d = self._dataset(args.dataset_id)
        return {
            "dataset_id": d.id,
            "table": relation_name(d.id),
            "row_count": d.row_count,
            "columns": [
                {
                    "name": c["name"], "dtype": c["dtype"],
                    "null_count": c["null_count"], "distinct_count": c["distinct_count"],
                }
                for c in DatasetService.columns_of(d)
            ],
        }

    def _profile_column(self, args: ProfileColumnArgs) -> dict[str, Any]:
        d = self._dataset(args.dataset_id)
        col = self._columns(d).get(args.column_name)
        if col is None:
            raise ToolError(f"Column '{args.column_name}' does not exist in {d.name}.")
        q = quote_ident(args.column_name)
        try:
            with open_dataset(self._path(d)) as con:
                if col["kind"] == "numeric":
                    row = con.execute(
                        f"SELECT MIN({q}), MAX({q}), AVG({q}), MEDIAN({q}), STDDEV({q}) "
                        f"FROM {VIEW_NAME}"
                    ).fetchone()
                    stats = dict(zip(("min", "max", "mean", "median", "stddev"), row or ()))
                    return {"column": col["name"], "dtype": col["dtype"],
                            "null_count": col["null_count"],
                            "numeric_stats": {k: to_json_value(v) for k, v in stats.items()}}
                rows = con.execute(
                    f"SELECT {q}, COUNT(*) c FROM {VIEW_NAME} GROUP BY 1 ORDER BY c DESC LIMIT ?",
                    [args.top_k],
                ).fetchall()
        except duckdb.Error as exc:
            raise ToolError("Column profiling failed.") from exc
        return {
            "column": col["name"], "dtype": col["dtype"], "null_count": col["null_count"],
            "distinct_count": col["distinct_count"],
            "top_values": {"untrusted_tool_data": [
                {"value": to_json_value(v), "count": int(c)} for v, c in rows
            ]},
        }

    def _sample_rows(self, args: SampleRowsArgs) -> dict[str, Any]:
        d = self._dataset(args.dataset_id)
        known = self._columns(d)
        cols = args.columns or list(known)
        missing = [c for c in cols if c not in known]
        if missing:
            raise ToolError(f"Unknown column(s) in {d.name}: {', '.join(missing)}.")
        select = ", ".join(quote_ident(c) for c in cols)
        limit = min(args.limit, self._settings.max_preview_rows)
        try:
            with open_dataset(self._path(d)) as con:
                rows = con.execute(f"SELECT {select} FROM {VIEW_NAME} LIMIT ?", [limit]).fetchall()
        except duckdb.Error as exc:
            raise ToolError("Sampling rows failed.") from exc
        sample = [[to_json_value(v) for v in r] for r in rows]
        return {"columns": cols, "untrusted_tool_data": sample}

    def _run_sql(self, args: SqlArgs) -> dict[str, Any]:
        relations = {relation_name(d.id): self._path(d) for d in self._datasets.values()}
        self.outcome.sql_attempts += 1
        try:
            sql = validate_readonly_sql(args.sql, set(relations))
        except UnsafeQueryError as exc:
            raise ToolError(f"Query rejected: {exc}") from exc
        try:
            with sandbox(relations) as con:
                result = run_query(
                    con, sql, self._settings.max_query_rows,
                    float(self._settings.query_timeout_seconds),
                )
        except QueryTimeoutError as exc:
            raise ToolError(str(exc)) from exc
        except duckdb.Error as exc:
            # DuckDB messages describe SQL problems (bad column, type mismatch) and contain no
            # host paths here because tables are in-memory; first line is enough to self-correct.
            raise ToolError(f"Query failed: {str(exc).splitlines()[0][:300]}") from exc
        self.outcome.sql = sql
        self.outcome.result = result
        preview = result["rows"][: self._settings.max_preview_rows]
        return {
            "columns": result["columns"],
            "row_count": result["row_count"],
            "truncated": result["truncated"],
            "preview_rows": {"untrusted_tool_data": preview},
            "note": "The user sees the full result table; summarize, do not repeat it.",
        }

    def _create_chart(self, args: ChartArgs) -> dict[str, Any]:
        self._dataset(args.dataset_id)
        is_xy = args.chart_type in ("scatter", "histogram")
        request = ChartRequest(
            chart_type=args.chart_type,
            x_field=args.x_field,
            y_field=None if args.chart_type == "histogram" else args.y_field,
            aggregation="sum" if is_xy else args.aggregation,
            time_grain=args.time_grain if args.chart_type == "line" else None,
            limit={"line": 240, "scatter": 500}.get(args.chart_type, 20),
            title=args.title,
        )
        chart = self._chart_service.compute(args.dataset_id, request)
        self.outcome.chart = chart
        return {"created": True, "title": chart.title, "points": len(chart.data)}
