"""Chart computation and data-driven chart suggestions over stored datasets."""


import logging
import re
from typing import Optional

import duckdb

from app.analytics import charts as chart_engine
from app.analytics.engine import ColumnProfile, open_dataset
from app.core.exceptions import AnalyticsExecutionError, InvalidChartRequestError
from app.db.models import Dataset
from app.schemas.chart import ChartPoint, ChartRequest, ChartResponse, ChartSuggestionsResponse
from app.services.dataset_service import DatasetService

logger = logging.getLogger(__name__)

SCATTER_POINT_LIMIT = 500
MAX_CATEGORY_CARDINALITY = 50
PIE_MAX_SLICES = 8
MAX_SUGGESTIONS = 8

MEASURE_HINTS = ("revenue", "sales", "amount", "total", "value", "price", "profit", "income")
SPEND_HINTS = ("spend", "cost", "budget", "expense")
CATEGORY_HINTS = ("category", "product", "channel", "region", "segment", "type", "source")
HIST_HINTS = ("order_value", "order value", "amount", "value", "price")

_AGG_LABEL = {"sum": "Total", "avg": "Average", "count": "Count", "min": "Min", "max": "Max"}


def humanize(name: str) -> str:
    """Turn a column name into a readable axis label."""
    words = re.sub(r"[_\-]+", " ", name).strip()
    return words[:1].upper() + words[1:] if words else name


def _rank(name: str, hints: tuple[str, ...]) -> int:
    lowered = name.lower()
    for idx, hint in enumerate(hints):
        if hint in lowered:
            return idx
    return len(hints)


def _is_identifier(col: ColumnProfile) -> bool:
    """Name-based ID detection; value uniqueness alone is not evidence (revenue can be unique)."""
    lowered = col["name"].lower().strip()
    return lowered in ("id", "index", "key") or lowered.endswith(("_id", " id", "_key", "_no"))


class ChartService:
    """Validates chart specs against dataset profiles and computes chart data with DuckDB."""

    def __init__(self, dataset_service: DatasetService) -> None:
        self._datasets = dataset_service

    def compute(self, dataset_id: str, request: ChartRequest) -> ChartResponse:
        dataset = self._datasets.get_or_404(dataset_id)
        columns = {c["name"]: c for c in DatasetService.columns_of(dataset)}
        self._validate(request, columns)
        try:
            with open_dataset(self._datasets.parquet_path(dataset)) as con:
                return self._compute(con, dataset, request, columns)
        except duckdb.Error as exc:
            raise AnalyticsExecutionError("Chart computation failed.") from exc

    def suggest(self, dataset_id: str) -> ChartSuggestionsResponse:
        """Compute a set of charts chosen from the dataset's actual column profile."""
        dataset = self._datasets.get_or_404(dataset_id)
        profile = DatasetService.columns_of(dataset)
        columns = {c["name"]: c for c in profile}
        charts: list[ChartResponse] = []
        try:
            with open_dataset(self._datasets.parquet_path(dataset)) as con:
                for request, rationale in self._plan(profile, dataset.row_count):
                    try:
                        chart = self._compute(con, dataset, request, columns)
                    except duckdb.Error:
                        logger.warning("Skipped suggested chart", exc_info=True)
                        continue
                    if chart.data:
                        chart.rationale = rationale
                        charts.append(chart)
        except duckdb.Error as exc:
            raise AnalyticsExecutionError("Chart suggestion failed.") from exc
        return ChartSuggestionsResponse(
            dataset_id=dataset.id, dataset_name=dataset.name, charts=charts
        )

    # ---- planning --------------------------------------------------------
    @staticmethod
    def _plan(profile: list[ColumnProfile], row_count: int) -> list[tuple[ChartRequest, str]]:
        numeric = [
            c for c in profile if c["kind"] == "numeric" and not _is_identifier(c)
        ]
        temporal = [c for c in profile if c["kind"] == "temporal"]
        categorical = [
            c
            for c in profile
            if c["kind"] in ("text", "boolean")
            and 2 <= c["distinct_count"] <= MAX_CATEGORY_CARDINALITY
        ]
        numeric.sort(key=lambda c: _rank(c["name"], MEASURE_HINTS))
        categorical.sort(key=lambda c: _rank(c["name"], CATEGORY_HINTS))
        spend = sorted(
            (c for c in numeric if _rank(c["name"], SPEND_HINTS) < len(SPEND_HINTS)),
            key=lambda c: _rank(c["name"], SPEND_HINTS),
        )
        measures = [c for c in numeric if c not in spend] or numeric
        measure: Optional[ColumnProfile] = measures[0] if measures else None
        plan: list[tuple[ChartRequest, str]] = []

        if temporal and measure:
            plan.append((
                ChartRequest(chart_type="line", x_field=temporal[0]["name"],
                             y_field=measure["name"], aggregation="sum", time_grain="month",
                             limit=240),
                f"Monthly total of '{measure['name']}' over '{temporal[0]['name']}'.",
            ))
        elif temporal:
            plan.append((
                ChartRequest(chart_type="line", x_field=temporal[0]["name"],
                             aggregation="count", time_grain="month", limit=240),
                f"Monthly row count over '{temporal[0]['name']}'.",
            ))

        for cat in categorical[:2]:
            if measure:
                plan.append((
                    ChartRequest(chart_type="bar", x_field=cat["name"], y_field=measure["name"],
                                 aggregation="sum", limit=15),
                    f"Total '{measure['name']}' per '{cat['name']}'.",
                ))
            else:
                plan.append((
                    ChartRequest(chart_type="bar", x_field=cat["name"], aggregation="count",
                                 limit=15),
                    f"Row count per '{cat['name']}'.",
                ))

        pie_cat = next((c for c in categorical if c["distinct_count"] <= PIE_MAX_SLICES), None)
        if pie_cat:
            plan.append((
                ChartRequest(chart_type="pie", x_field=pie_cat["name"],
                             y_field=measure["name"] if measure else None,
                             aggregation="sum" if measure else "count", limit=PIE_MAX_SLICES,
                             title=f"Share of {humanize(measure['name']) if measure else 'rows'}"
                                   f" by {humanize(pie_cat['name'])}"),
                f"Share of {repr(measure['name']) if measure else 'rows'} by '{pie_cat['name']}'.",
            ))

        hist_candidates = sorted(measures, key=lambda c: _rank(c["name"], HIST_HINTS))
        if hist_candidates:
            col = hist_candidates[0]
            plan.append((
                ChartRequest(chart_type="histogram", x_field=col["name"], bins=20),
                f"Distribution of '{col['name']}'.",
            ))

        if spend and measure and spend[0]["name"] != measure["name"]:
            plan.append((
                ChartRequest(chart_type="scatter", x_field=spend[0]["name"],
                             y_field=measure["name"], limit=SCATTER_POINT_LIMIT),
                f"'{spend[0]['name']}' versus '{measure['name']}' per row.",
            ))
            if temporal:
                plan.append((
                    ChartRequest(chart_type="line", x_field=temporal[0]["name"],
                                 y_field=measure["name"], denominator_field=spend[0]["name"],
                                 aggregation="ratio", time_grain="month", limit=240,
                                 title=f"Monthly {humanize(measure['name'])} / "
                                       f"{humanize(spend[0]['name'])} (ROAS)"),
                    f"Monthly sum of '{measure['name']}' divided by sum of "
                    f"'{spend[0]['name']}'.",
                ))
        elif len(numeric) >= 2:
            plan.append((
                ChartRequest(chart_type="scatter", x_field=numeric[1]["name"],
                             y_field=numeric[0]["name"], limit=SCATTER_POINT_LIMIT),
                f"'{numeric[1]['name']}' versus '{numeric[0]['name']}' per row.",
            ))
        return plan[:MAX_SUGGESTIONS]

    # ---- validation & computation -----------------------------------------
    @staticmethod
    def _require(columns: dict[str, ColumnProfile], name: Optional[str], kinds: tuple[str, ...],
                 role: str) -> None:
        if name is None:
            return
        col = columns.get(name)
        if col is None:
            raise InvalidChartRequestError(
                f"Column '{name}' does not exist in this dataset.", {"field": role}
            )
        if kinds and col["kind"] not in kinds:
            raise InvalidChartRequestError(
                f"Column '{name}' ({col['dtype']}) cannot be used as {role}; "
                f"expected {' or '.join(kinds)}.",
                {"field": role},
            )

    def _validate(self, req: ChartRequest, columns: dict[str, ColumnProfile]) -> None:
        numeric: tuple[str, ...] = ("numeric",)
        if req.chart_type in ("histogram",):
            self._require(columns, req.x_field, numeric, "x_field")
        elif req.chart_type == "scatter":
            self._require(columns, req.x_field, numeric, "x_field")
            self._require(columns, req.y_field, numeric, "y_field")
        else:
            x_kinds: tuple[str, ...] = ("temporal",) if req.time_grain else ()
            self._require(columns, req.x_field, x_kinds, "x_field")
            y_kinds: tuple[str, ...] = () if req.aggregation == "count" else numeric
            self._require(columns, req.y_field, y_kinds, "y_field")
            self._require(columns, req.denominator_field, numeric, "denominator_field")

    def _compute(
        self,
        con: duckdb.DuckDBPyConnection,
        dataset: Dataset,
        req: ChartRequest,
        columns: dict[str, ColumnProfile],
    ) -> ChartResponse:
        truncated = False
        x_label = humanize(req.x_field)
        if req.chart_type == "histogram":
            raw = chart_engine.histogram(con, req.x_field, req.bins)
            points = [ChartPoint(x=p["x"], y=p["y"]) for p in raw]
            y_label = "Count"
            title = req.title or f"Distribution of {x_label}"
        elif req.chart_type == "scatter":
            assert req.y_field is not None
            raw, truncated = chart_engine.scatter(con, req.x_field, req.y_field, req.limit)
            points = [ChartPoint(**p) for p in raw]
            y_label = humanize(req.y_field)
            title = req.title or f"{x_label} vs {y_label}"
        else:
            agg_sql = chart_engine.aggregate_expr(
                req.aggregation, req.y_field, req.denominator_field
            )
            is_time = req.time_grain is not None or (
                req.chart_type == "line" and columns[req.x_field]["kind"] == "temporal"
            )
            if is_time:
                grain = req.time_grain or "month"
                raw, truncated = chart_engine.by_time(con, req.x_field, agg_sql, grain, req.limit)
            else:
                raw, truncated = chart_engine.by_category(
                    con, req.x_field, agg_sql, req.limit, order_by_x=req.chart_type == "line"
                )
            points = [ChartPoint(**p) for p in raw]
            if req.aggregation == "ratio":
                assert req.y_field and req.denominator_field
                y_label = f"{humanize(req.y_field)} / {humanize(req.denominator_field)}"
            elif req.aggregation == "count" and not req.y_field:
                y_label = "Row count"
            else:
                y_label = f"{_AGG_LABEL[req.aggregation]} {humanize(req.y_field or '')}".strip()
            prefix = f"{(req.time_grain or 'month').capitalize()}ly " if is_time else ""
            prefix = prefix.replace("Dayly", "Daily")
            title = req.title or (
                f"{prefix}{y_label} trend" if is_time else f"{y_label} by {x_label}"
            )
        return ChartResponse(
            chart_type=req.chart_type,
            title=title,
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            x_field=req.x_field,
            y_field=req.y_field,
            x_label=x_label,
            y_label=y_label,
            data=points,
            truncated=truncated,
            spec=req,
        )
