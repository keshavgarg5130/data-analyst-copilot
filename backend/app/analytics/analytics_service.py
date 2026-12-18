import math
from collections.abc import Sequence
from typing import Any, Optional

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.analytics.duckdb_runner import (
    QueryResult,
    quote_identifier,
    run_readonly_query,
)
from app.analytics.duckdb_store import relation_name_for_dataset
from app.core.config import Settings
from app.core.exceptions import (
    DatasetAccessError,
    DatasetNotFoundError,
    InvalidAnalyticsRequestError,
)
from app.db.models.dataset import Dataset
from app.repositories.dataset_repository import DatasetRepository
from app.schemas.analytics import (
    AggregateDataRequest,
    AggregationMetric,
    CompareDatasetsRequest,
    DatasetAnalyzeRequest,
    DetectAnomaliesRequest,
    FilterCondition,
    GenerateChartDataRequest,
    GetSampleRowsRequest,
)

MetricSpec = tuple[str, str]
DimensionSpec = tuple[str, str]


class AnalyticsService:
    """Grounded analytics over persisted dataset metadata and read-only DuckDB tables."""

    def __init__(self, settings: Settings, db_session: Session) -> None:
        self._settings = settings
        self._db_session = db_session
        self._dataset_repository = DatasetRepository(db_session)

    def _get_dataset(self, dataset_id: str) -> Dataset:
        dataset = self._dataset_repository.get_by_id(dataset_id)
        if dataset is None:
            raise DatasetNotFoundError(dataset_id)
        return dataset

    def _profile_columns(self, dataset: Dataset) -> list[dict[str, Any]]:
        raw_columns = (
            dataset.profile.get("columns", []) if isinstance(dataset.profile, dict) else []
        )
        return [column for column in raw_columns if isinstance(column, dict)]

    def _resolve_column(self, dataset: Dataset, column_name: str) -> dict[str, Any]:
        if not isinstance(column_name, str) or not column_name.strip():
            raise InvalidAnalyticsRequestError("Column name must not be empty.")
        columns = self._profile_columns(dataset)
        for column in columns:
            if str(column.get("name")) == column_name:
                return column
        lowered = column_name.lower()
        matches = [column for column in columns if str(column.get("name")).lower() == lowered]
        if len(matches) == 1:
            return matches[0]
        raise InvalidAnalyticsRequestError(
            f"Column '{column_name}' does not exist in the selected dataset.",
            code="COLUMN_NOT_FOUND",
            details={"column": column_name},
        )

    @staticmethod
    def _semantic_type(column: dict[str, Any]) -> str:
        return str(column.get("semantic_type", "categorical"))

    def _require_numeric(self, column: dict[str, Any]) -> None:
        if self._semantic_type(column) != "numeric":
            raise InvalidAnalyticsRequestError(
                f"Column '{column.get('name')}' must be numeric for this operation.",
                code="INCOMPATIBLE_COLUMN_TYPE",
                details={"column": str(column.get("name"))},
            )

    @staticmethod
    def _require_datetime(column: dict[str, Any]) -> None:
        if str(column.get("semantic_type")) != "datetime":
            raise InvalidAnalyticsRequestError(
                f"Column '{column.get('name')}' must be date or datetime for this operation.",
                code="INCOMPATIBLE_COLUMN_TYPE",
                details={"column": str(column.get("name"))},
            )

    @staticmethod
    def _unique_key(candidate: str, used: set[str]) -> str:
        base = candidate.strip() or "value"
        key = base
        suffix = 2
        while key.lower() in used:
            key = f"{base}_{suffix}"
            suffix += 1
        used.add(key.lower())
        return key

    def _build_filters(
        self,
        dataset: Dataset,
        filters: Sequence[FilterCondition],
    ) -> tuple[str, list[Any]]:
        if not filters:
            return "", []
        clauses: list[str] = []
        params: list[Any] = []
        for condition in filters:
            column = self._resolve_column(dataset, condition.column)
            identifier = quote_identifier(str(column["name"]))
            operator = condition.operator
            if operator in ("is_null", "is_not_null"):
                clauses.append(
                    f"{identifier} IS NULL"
                    if operator == "is_null"
                    else f"{identifier} IS NOT NULL"
                )
                continue
            if condition.value is None:
                raise InvalidAnalyticsRequestError(
                    f"Filter on column '{column['name']}' requires a value."
                )
            if operator in ("contains", "not_contains"):
                pattern = f"%{condition.value}%"
                sql_operator = "ILIKE" if operator == "contains" else "NOT ILIKE"
                clauses.append(f"CAST({identifier} AS VARCHAR) {sql_operator} ?")
                params.append(pattern)
                continue
            sql_operator = {
                "=": "=",
                "!=": "!=",
                ">": ">",
                ">=": ">=",
                "<": "<",
                "<=": "<=",
            }[operator]
            clauses.append(f"{identifier} {sql_operator} ?")
            params.append(condition.value)
        return " WHERE " + " AND ".join(clauses), params

    def _build_dimensions(
        self,
        dataset: Dataset,
        group_by: Sequence[str],
        date_column: Optional[str],
        date_grain: Optional[str],
        used_keys: set[str],
    ) -> list[DimensionSpec]:
        dimensions: list[DimensionSpec] = []
        for raw_column in group_by:
            column = self._resolve_column(dataset, raw_column)
            identifier = quote_identifier(str(column["name"]))
            key = self._unique_key(str(column["name"]), used_keys)
            dimensions.append((identifier, key))
        if date_column is not None:
            column = self._resolve_column(dataset, date_column)
            self._require_datetime(column)
            grain = date_grain or "day"
            if grain not in ("day", "week", "month", "quarter", "year"):
                raise InvalidAnalyticsRequestError("Unsupported date grain.")
            identifier = quote_identifier(str(column["name"]))
            key = self._unique_key(f"{column['name']}_{grain}", used_keys)
            # CAST to DATE: all grains are >= day, and DuckDB versions differ on whether
            # DATE_TRUNC over a TIMESTAMP returns DATE or TIMESTAMP.
            expression = f"CAST(DATE_TRUNC('{grain}', TRY_CAST({identifier} AS TIMESTAMP)) AS DATE)"
            dimensions.append((expression, key))
        return dimensions

    def _build_metrics(
        self,
        dataset: Dataset,
        metrics: Sequence[AggregationMetric],
        used_keys: set[str],
    ) -> list[MetricSpec]:
        resolved_metrics: list[MetricSpec] = []
        for metric in metrics:
            operation = metric.operation
            column: Optional[dict[str, Any]] = None
            if metric.column is not None:
                column = self._resolve_column(dataset, metric.column)
            if operation in ("sum", "avg", "median", "min", "max"):
                if column is None:
                    raise InvalidAnalyticsRequestError(
                        f"Aggregation '{operation}' requires a column."
                    )
                if operation in ("sum", "avg", "median"):
                    self._require_numeric(column)
                identifier = quote_identifier(str(column["name"]))
                if operation == "sum":
                    expression = f"SUM(CAST({identifier} AS DOUBLE))"
                elif operation == "avg":
                    expression = f"AVG(CAST({identifier} AS DOUBLE))"
                elif operation == "median":
                    expression = f"MEDIAN(CAST({identifier} AS DOUBLE))"
                elif operation == "min":
                    expression = f"MIN({identifier})"
                else:
                    expression = f"MAX({identifier})"
            else:
                if column is None:
                    expression = "COUNT(*)"
                else:
                    expression = f"COUNT({quote_identifier(str(column['name']))})"

            if metric.output_name is not None:
                candidate = metric.output_name.strip()
            elif column is None:
                candidate = operation
            else:
                candidate = f"{operation}_{column['name']}"
            key = self._unique_key(candidate, used_keys)
            resolved_metrics.append((expression, key))
        return resolved_metrics

    def _build_aggregate_query(
        self,
        dataset: Dataset,
        dimensions: list[DimensionSpec],
        metrics: list[MetricSpec],
        filters: Sequence[FilterCondition],
        limit: int,
        order_by: Optional[str],
        order_direction: str,
    ) -> tuple[str, list[Any], list[str], list[str]]:
        relation = quote_identifier(relation_name_for_dataset(dataset.id))
        select_items: list[str] = []
        group_expressions: list[str] = []
        dimension_keys: list[str] = []
        for expression, key in dimensions:
            select_items.append(f"{expression} AS {quote_identifier(key)}")
            group_expressions.append(expression)
            dimension_keys.append(key)
        metric_keys: list[str] = []
        for expression, key in metrics:
            select_items.append(f"{expression} AS {quote_identifier(key)}")
            metric_keys.append(key)

        where_clause, params = self._build_filters(dataset, filters)
        sql = f"SELECT {', '.join(select_items)} FROM {relation}{where_clause}"
        if group_expressions:
            sql += " GROUP BY " + ", ".join(
                str(index + 1) for index in range(len(group_expressions))
            )

        available_keys = dimension_keys + metric_keys
        order_key: Optional[str] = None
        direction = "DESC" if order_direction.lower() == "desc" else "ASC"
        if order_by is not None:
            lowered = order_by.lower()
            for key in available_keys:
                if key.lower() == lowered:
                    order_key = key
                    break
            if order_key is None:
                column = self._resolve_column(dataset, order_by)
                for key in dimension_keys:
                    if key.lower() == str(column["name"]).lower():
                        order_key = key
                        break
            if order_key is None:
                raise InvalidAnalyticsRequestError(
                    f"order_by '{order_by}' does not match a result column.",
                    code="INVALID_ORDER_BY",
                )
        else:
            order_key = (
                metric_keys[0] if metric_keys else (dimension_keys[0] if dimension_keys else None)
            )
        if order_key is not None:
            sql += f" ORDER BY {quote_identifier(order_key)} {direction}"
        sql += f" LIMIT {int(limit)}"
        return sql, params, dimension_keys, metric_keys

    def _run_dataset_sql(
        self,
        dataset: Dataset,
        sql: str,
        params: Optional[Sequence[Any]] = None,
        allow_placeholders: bool = True,
    ) -> QueryResult:
        return run_readonly_query(
            self._settings.duckdb_dir,
            sql,
            [relation_name_for_dataset(dataset.id)],
            params=params,
            max_rows=self._settings.max_query_rows,
            timeout_seconds=self._settings.query_timeout_seconds,
            allow_placeholders=allow_placeholders,
        )

    def get_schema(self, dataset_id: str) -> dict[str, Any]:
        """Return dataset schema metadata for tool and API use."""
        dataset = self._get_dataset(dataset_id)
        return {
            "dataset_id": dataset.id,
            "filename": dataset.filename,
            "relation_name": relation_name_for_dataset(dataset.id),
            "row_count": dataset.row_count,
            "column_count": dataset.column_count,
            "columns": dataset.columns,
        }

    def get_profile(self, dataset_id: str) -> dict[str, Any]:
        """Return dataset metadata and its computed profile."""
        dataset = self._get_dataset(dataset_id)
        return {
            "dataset_id": dataset.id,
            "filename": dataset.filename,
            "row_count": dataset.row_count,
            "column_count": dataset.column_count,
            "profile": dataset.profile,
        }

    def get_sample_rows(
        self,
        dataset_id: str,
        request: Optional[GetSampleRowsRequest] = None,
    ) -> dict[str, Any]:
        """Return a bounded, column-validated sample of dataset rows."""
        dataset = self._get_dataset(dataset_id)
        options = request or GetSampleRowsRequest()
        limit = min(options.limit, self._settings.max_preview_rows)
        if options.columns:
            columns = [str(self._resolve_column(dataset, name)["name"]) for name in options.columns]
            select_list = ", ".join(quote_identifier(name) for name in columns)
        else:
            select_list = "*"
        relation = quote_identifier(relation_name_for_dataset(dataset.id))
        sql = f"SELECT {select_list} FROM {relation} LIMIT {int(limit)}"
        result = run_readonly_query(
            self._settings.duckdb_dir,
            sql,
            [relation_name_for_dataset(dataset.id)],
            max_rows=limit,
            timeout_seconds=self._settings.query_timeout_seconds,
            allow_placeholders=True,
        )
        return {
            "dataset_id": dataset.id,
            "columns": result["columns"],
            "rows": result["rows"],
            "row_count": result["row_count"],
            "truncated": result["truncated"],
        }

    def execute_readonly_sql(self, dataset_id: str, sql: str) -> dict[str, Any]:
        """Validate and execute a read-only query scoped to one dataset table."""
        dataset = self._get_dataset(dataset_id)
        result = run_readonly_query(
            self._settings.duckdb_dir,
            sql,
            [relation_name_for_dataset(dataset.id)],
            max_rows=self._settings.max_query_rows,
            timeout_seconds=self._settings.query_timeout_seconds,
            allow_placeholders=False,
        )
        return {
            "dataset_id": dataset.id,
            "columns": result["columns"],
            "rows": result["rows"],
            "row_count": result["row_count"],
            "truncated": result["truncated"],
            "assumptions": [
                "Only the selected dataset's read-only table is accessible to this query."
            ],
        }

    def aggregate_data(self, dataset_id: str, request: AggregateDataRequest) -> dict[str, Any]:
        """Run a parameterized grouped aggregation over one dataset."""
        dataset = self._get_dataset(dataset_id)
        used_keys: set[str] = set()
        dimensions = self._build_dimensions(
            dataset,
            request.group_by,
            request.date_column,
            request.date_grain,
            used_keys,
        )
        metrics = self._build_metrics(dataset, request.metrics, used_keys)
        sql, params, dimension_keys, metric_keys = self._build_aggregate_query(
            dataset,
            dimensions,
            metrics,
            request.filters,
            request.limit,
            request.order_by,
            request.order_direction,
        )
        result = self._run_dataset_sql(dataset, sql, params=params)
        assumptions = [
            "Filters are combined with AND using bound parameters.",
            "Aggregate functions ignore NULL values except COUNT(*).",
        ]
        if request.date_column is not None:
            grain = request.date_grain or "day"
            assumptions.append(f"Date values from '{request.date_column}' are grouped by {grain}.")
        return {
            "dataset_id": dataset.id,
            "columns": result["columns"],
            "rows": result["rows"],
            "row_count": result["row_count"],
            "truncated": result["truncated"],
            "dimension_keys": dimension_keys,
            "metric_keys": metric_keys,
            "assumptions": assumptions,
        }

    def compare_datasets(
        self,
        request: CompareDatasetsRequest,
        allowed_dataset_ids: Optional[Sequence[str]] = None,
    ) -> dict[str, Any]:
        """Compare a compatible metric across multiple datasets in long format."""
        dataset_ids = request.dataset_ids
        datasets = [self._get_dataset(dataset_id) for dataset_id in dataset_ids]
        if allowed_dataset_ids is not None:
            allowed = set(allowed_dataset_ids)
            for dataset_id in dataset_ids:
                if dataset_id not in allowed:
                    raise DatasetAccessError(dataset_id)

        metric = request.metric
        column_name: Optional[str] = None
        column_semantic: Optional[str] = None
        if request.column is not None or metric != "count":
            if request.column is None:
                raise InvalidAnalyticsRequestError(
                    f"Comparison metric '{metric}' requires a column present in every dataset."
                )
            resolved_columns = [
                self._resolve_column(dataset, request.column) for dataset in datasets
            ]
            column_name = str(resolved_columns[0]["name"])
            column_semantic = self._semantic_type(resolved_columns[0])
            for column in resolved_columns:
                if self._semantic_type(column) != column_semantic:
                    raise InvalidAnalyticsRequestError(
                        "The comparison column has incompatible types across datasets.",
                        code="INCOMPATIBLE_COLUMN_TYPE",
                        details={"column": request.column},
                    )
            if metric != "count" and column_semantic != "numeric":
                raise InvalidAnalyticsRequestError(
                    "Numeric comparison metrics require a numeric column in every dataset.",
                    code="INCOMPATIBLE_COLUMN_TYPE",
                    details={"column": request.column},
                )

        if request.group_by is not None and request.date_column is not None:
            raise InvalidAnalyticsRequestError(
                "Provide either group_by or date_column for comparison, not both."
            )

        if request.group_by is not None:
            resolved_groups = [
                self._resolve_column(dataset, request.group_by) for dataset in datasets
            ]
            group_semantic = self._semantic_type(resolved_groups[0])
            for column in resolved_groups:
                if self._semantic_type(column) != group_semantic:
                    raise InvalidAnalyticsRequestError(
                        "The group_by column has incompatible types across datasets.",
                        code="INCOMPATIBLE_COLUMN_TYPE",
                        details={"column": request.group_by},
                    )
        if request.date_column is not None:
            for dataset in datasets:
                column = self._resolve_column(dataset, request.date_column)
                self._require_datetime(column)

        combined_rows: list[dict[str, Any]] = []
        for dataset in datasets:
            relation = quote_identifier(relation_name_for_dataset(dataset.id))
            where_clause, params = self._build_filters(dataset, request.filters)
            if metric == "count":
                if column_name is not None:
                    metric_column = self._resolve_column(dataset, request.column or column_name)
                    metric_expression = f"COUNT({quote_identifier(str(metric_column['name']))})"
                else:
                    metric_expression = "COUNT(*)"
            else:
                metric_column = self._resolve_column(dataset, request.column or column_name or "")
                cast_expression = f"CAST({quote_identifier(str(metric_column['name']))} AS DOUBLE)"
                metric_expression = {
                    "sum": f"SUM({cast_expression})",
                    "avg": f"AVG({cast_expression})",
                    "median": f"MEDIAN({cast_expression})",
                    "min": f"MIN({quote_identifier(str(metric_column['name']))})",
                    "max": f"MAX({quote_identifier(str(metric_column['name']))})",
                }[metric]

            group_expression: Optional[str] = None
            if request.group_by is not None:
                group_column = self._resolve_column(dataset, request.group_by)
                group_expression = quote_identifier(str(group_column["name"]))
            elif request.date_column is not None:
                date_column = self._resolve_column(dataset, request.date_column)
                grain = request.date_grain or "day"
                group_expression = (
                    f"CAST(DATE_TRUNC('{grain}', "
                    f"TRY_CAST({quote_identifier(str(date_column['name']))} AS TIMESTAMP)) AS DATE)"
                )

            if group_expression is None:
                sql = (
                    f"SELECT 'all' AS category, {metric_expression} AS value "
                    f"FROM {relation}{where_clause}"
                )
            else:
                sql = (
                    f"SELECT {group_expression} AS category, {metric_expression} AS value "
                    f"FROM {relation}{where_clause} GROUP BY 1 ORDER BY value DESC "
                    f"LIMIT {int(request.limit)}"
                )
            result = self._run_dataset_sql(dataset, sql, params=params)
            for row in result["rows"]:
                combined_rows.append(
                    {
                        "dataset_id": dataset.id,
                        "dataset": dataset.filename,
                        "category": row.get("category"),
                        "value": row.get("value"),
                    }
                )
        return {
            "dataset_ids": [dataset.id for dataset in datasets],
            "metric": metric,
            "columns": ["dataset_id", "dataset", "category", "value"],
            "rows": combined_rows,
            "row_count": len(combined_rows),
            "truncated": False,
            "assumptions": [
                "Each dataset is aggregated independently.",
                "Missing categories are not imputed across datasets.",
                "category is 'all' when no grouping is requested.",
            ],
        }

    def _find_numeric_outliers(
        self,
        dataset: Dataset,
        column: dict[str, Any],
        method: str,
        limit: int,
        iqr_multiplier: float,
        zscore_threshold: float,
    ) -> tuple[Optional[dict[str, Any]], Optional[str]]:
        relation = quote_identifier(relation_name_for_dataset(dataset.id))
        identifier = quote_identifier(str(column["name"]))
        column_label = str(column["name"])
        if method == "iqr":
            stats_sql = (
                f"SELECT quantile_cont(CAST({identifier} AS DOUBLE), 0.25) AS q1, "
                f"quantile_cont(CAST({identifier} AS DOUBLE), 0.75) AS q3, "
                f"MEDIAN(CAST({identifier} AS DOUBLE)) AS median_value, "
                f"COUNT(CAST({identifier} AS DOUBLE)) AS non_null_count "
                f"FROM {relation} WHERE {identifier} IS NOT NULL"
            )
            stats = self._run_dataset_sql(dataset, stats_sql)["rows"]
            if not stats or stats[0].get("q1") is None or stats[0].get("q3") is None:
                return None, f"Skipped IQR for '{column_label}': insufficient numeric values."
            non_null_count = int(stats[0].get("non_null_count") or 0)
            if non_null_count < 4:
                return None, f"Skipped IQR for '{column_label}': fewer than 4 numeric values."
            q1 = float(stats[0]["q1"])
            q3 = float(stats[0]["q3"])
            median_value = float(stats[0]["median_value"])
            iqr = q3 - q1
            lower_bound = q1 - iqr_multiplier * iqr
            upper_bound = q3 + iqr_multiplier * iqr
            count_sql = (
                f"SELECT COUNT(*) AS outlier_count FROM {relation} "
                f"WHERE {identifier} IS NOT NULL "
                f"AND (CAST({identifier} AS DOUBLE) < ? OR CAST({identifier} AS DOUBLE) > ?)"
            )
            count_row = self._run_dataset_sql(
                dataset, count_sql, params=[lower_bound, upper_bound]
            )["rows"]
            outlier_count = int(count_row[0]["outlier_count"]) if count_row else 0
            if outlier_count == 0:
                return None, None
            outliers_sql = (
                f"SELECT rowid AS row_index, CAST({identifier} AS DOUBLE) AS value "
                f"FROM {relation} WHERE {identifier} IS NOT NULL "
                f"AND (CAST({identifier} AS DOUBLE) < ? OR CAST({identifier} AS DOUBLE) > ?) "
                f"ORDER BY ABS(CAST({identifier} AS DOUBLE) - ?) DESC LIMIT ?"
            )
            rows = self._run_dataset_sql(
                dataset,
                outliers_sql,
                params=[lower_bound, upper_bound, median_value, int(limit)],
            )["rows"]
            return (
                {
                    "method": "iqr",
                    "column": column_label,
                    "severity": "high"
                    if outlier_count >= max(3, non_null_count * 0.05)
                    else "medium",
                    "summary": (
                        f"Column '{column_label}' has {outlier_count} IQR outlier(s) outside "
                        f"[{lower_bound:.4g}, {upper_bound:.4g}]."
                    ),
                    "details": {
                        "q1": q1,
                        "q3": q3,
                        "iqr": iqr,
                        "median": median_value,
                        "lower_bound": lower_bound,
                        "upper_bound": upper_bound,
                        "iqr_multiplier": iqr_multiplier,
                        "outlier_count": outlier_count,
                        "non_null_count": non_null_count,
                        "outliers": rows,
                    },
                },
                None,
            )

        stats_sql = (
            f"SELECT AVG(CAST({identifier} AS DOUBLE)) AS mean_value, "
            f"STDDEV_SAMP(CAST({identifier} AS DOUBLE)) AS std_value, "
            f"COUNT(CAST({identifier} AS DOUBLE)) AS non_null_count "
            f"FROM {relation} WHERE {identifier} IS NOT NULL"
        )
        stats = self._run_dataset_sql(dataset, stats_sql)["rows"]
        if not stats or stats[0].get("mean_value") is None:
            return None, f"Skipped z-score for '{column_label}': insufficient numeric values."
        non_null_count = int(stats[0].get("non_null_count") or 0)
        if non_null_count < 3 or stats[0].get("std_value") is None:
            return None, f"Skipped z-score for '{column_label}': insufficient variance or values."
        mean_value = float(stats[0]["mean_value"])
        std_value = float(stats[0]["std_value"])
        if std_value <= 0:
            return None, f"Skipped z-score for '{column_label}': standard deviation is zero."
        count_sql = (
            f"SELECT COUNT(*) AS outlier_count FROM {relation} "
            f"WHERE {identifier} IS NOT NULL AND "
            f"ABS((CAST({identifier} AS DOUBLE) - ?) / ?) > ?"
        )
        count_row = self._run_dataset_sql(
            dataset, count_sql, params=[mean_value, std_value, zscore_threshold]
        )["rows"]
        outlier_count = int(count_row[0]["outlier_count"]) if count_row else 0
        if outlier_count == 0:
            return None, None
        outliers_sql = (
            f"SELECT rowid AS row_index, CAST({identifier} AS DOUBLE) AS value "
            f"FROM {relation} WHERE {identifier} IS NOT NULL AND "
            f"ABS((CAST({identifier} AS DOUBLE) - ?) / ?) > ? "
            f"ORDER BY ABS((CAST({identifier} AS DOUBLE) - ?) / ?) DESC LIMIT ?"
        )
        rows = self._run_dataset_sql(
            dataset,
            outliers_sql,
            params=[
                mean_value,
                std_value,
                zscore_threshold,
                mean_value,
                std_value,
                int(limit),
            ],
        )["rows"]
        lower_bound = mean_value - zscore_threshold * std_value
        upper_bound = mean_value + zscore_threshold * std_value
        return (
            {
                "method": "zscore",
                "column": column_label,
                "severity": "high" if outlier_count >= max(3, non_null_count * 0.05) else "medium",
                "summary": (
                    f"Column '{column_label}' has {outlier_count} z-score outlier(s) beyond "
                    f"{zscore_threshold} standard deviations."
                ),
                "details": {
                    "mean": mean_value,
                    "std": std_value,
                    "zscore_threshold": zscore_threshold,
                    "lower_bound": lower_bound,
                    "upper_bound": upper_bound,
                    "outlier_count": outlier_count,
                    "non_null_count": non_null_count,
                    "outliers": rows,
                },
            },
            None,
        )

    def detect_anomalies(
        self,
        dataset_id: str,
        request: Optional[DetectAnomaliesRequest] = None,
    ) -> dict[str, Any]:
        """Detect statistical and data-quality anomalies using explicit heuristics."""
        dataset = self._get_dataset(dataset_id)
        options = request or DetectAnomaliesRequest()
        all_columns = self._profile_columns(dataset)
        if options.columns:
            selected_columns = [self._resolve_column(dataset, name) for name in options.columns]
        else:
            selected_columns = list(all_columns)
        methods = options.methods or ["iqr", "zscore", "missing", "category_frequency"]
        findings: list[dict[str, Any]] = []
        limitations: list[str] = []

        if "iqr" in methods or "zscore" in methods:
            numeric_columns = [
                column for column in selected_columns if self._semantic_type(column) == "numeric"
            ]
            if not numeric_columns:
                limitations.append("No numeric columns were selected for IQR or z-score detection.")
            for method in ("iqr", "zscore"):
                if method not in methods:
                    continue
                for column in numeric_columns:
                    finding, limitation = self._find_numeric_outliers(
                        dataset,
                        column,
                        method,
                        options.limit,
                        options.iqr_multiplier,
                        options.zscore_threshold,
                    )
                    if (
                        finding is not None
                        and len([item for item in findings if item["method"] == method])
                        < options.limit
                    ):
                        findings.append(finding)
                    if limitation is not None:
                        limitations.append(limitation)

        if "missing" in methods:
            missing_findings: list[dict[str, Any]] = []
            for column in selected_columns:
                missing_count = int(column.get("missing_count") or 0)
                if missing_count <= 0:
                    continue
                missing_percentage = float(column.get("missing_percentage") or 0.0)
                severity = (
                    "high"
                    if missing_percentage >= 50
                    else ("medium" if missing_percentage >= 10 else "low")
                )
                missing_findings.append(
                    {
                        "method": "missing",
                        "column": str(column.get("name")),
                        "severity": severity,
                        "summary": (
                            f"Column '{column.get('name')}' has {missing_count} missing value(s) "
                            f"({missing_percentage:.2f}%)."
                        ),
                        "details": {
                            "missing_count": missing_count,
                            "missing_percentage": missing_percentage,
                        },
                    }
                )
            missing_findings.sort(
                key=lambda item: float(item["details"]["missing_percentage"]), reverse=True
            )
            findings.extend(missing_findings[: options.limit])

        if "category_frequency" in methods:
            total_rows = int(dataset.row_count)
            threshold_count = max(1, int(math.floor(total_rows * options.rare_category_ratio)))
            category_findings: list[dict[str, Any]] = []
            for column in selected_columns:
                semantic_type = self._semantic_type(column)
                if semantic_type not in ("categorical", "boolean"):
                    continue
                unique_count = int(column.get("unique_count") or 0)
                if unique_count < 2 or unique_count > 30 or total_rows < 5:
                    continue
                identifier = quote_identifier(str(column["name"]))
                relation = quote_identifier(relation_name_for_dataset(dataset.id))
                rare_sql = (
                    f"SELECT {identifier} AS value, COUNT(*) AS count FROM {relation} "
                    f"WHERE {identifier} IS NOT NULL GROUP BY 1 HAVING COUNT(*) <= ? "
                    f"ORDER BY count ASC, value ASC LIMIT ?"
                )
                rows = self._run_dataset_sql(
                    dataset, rare_sql, params=[threshold_count, options.limit]
                )["rows"]
                if not rows:
                    continue
                rare_total = sum(int(row.get("count") or 0) for row in rows)
                category_findings.append(
                    {
                        "method": "category_frequency",
                        "column": str(column["name"]),
                        "severity": "medium" if rare_total >= max(2, total_rows * 0.01) else "low",
                        "summary": (
                            f"Column '{column['name']}' contains {len(rows)} rare categor"
                            f"{'y' if len(rows) == 1 else 'ies'} at or below the frequency "
                            f"threshold of {threshold_count} row(s)."
                        ),
                        "details": {
                            "total_rows": total_rows,
                            "rare_category_ratio": options.rare_category_ratio,
                            "threshold_count": threshold_count,
                            "rare_values": rows,
                            "rare_value_total": rare_total,
                        },
                    }
                )
            findings.extend(category_findings[: options.limit])

        assumptions = [
            f"IQR outliers lie outside Q1 - {options.iqr_multiplier}*IQR and "
            f"Q3 + {options.iqr_multiplier}*IQR.",
            f"Z-score outliers use sample standard deviation and threshold "
            f"{options.zscore_threshold}.",
            "Missing counts come from the persisted dataset profile.",
            "Rare categories are flagged heuristically for low-cardinality categorical columns.",
        ]
        limitations.append(
            "Anomaly detection is statistical and heuristic; flagged values are not "
            "confirmed errors."
        )
        if not findings:
            limitations.append("No anomalies matched the selected methods and thresholds.")
        return {
            "dataset_id": dataset.id,
            "findings": findings,
            "finding_count": len(findings),
            "assumptions": assumptions,
            "limitations": limitations,
        }

    def _chart_bounds(
        self,
        dataset: Dataset,
        column: dict[str, Any],
        filters: Sequence[FilterCondition],
    ) -> tuple[Optional[float], Optional[float], int, list[Any]]:
        identifier = quote_identifier(str(column["name"]))
        relation = quote_identifier(relation_name_for_dataset(dataset.id))
        filter_clause, filter_params = self._build_filters(dataset, filters)
        conditions = f"{identifier} IS NOT NULL"
        if filter_clause:
            conditions += " AND " + filter_clause.removeprefix(" WHERE ")
        sql = (
            f"SELECT MIN(CAST({identifier} AS DOUBLE)) AS lo, "
            f"MAX(CAST({identifier} AS DOUBLE)) AS hi, "
            f"COUNT(CAST({identifier} AS DOUBLE)) AS n FROM {relation} "
            f"WHERE {conditions}"
        )
        rows = self._run_dataset_sql(dataset, sql, params=filter_params)["rows"]
        if not rows or rows[0].get("lo") is None or rows[0].get("hi") is None:
            return None, None, 0, filter_params
        return (
            float(rows[0]["lo"]),
            float(rows[0]["hi"]),
            int(rows[0].get("n") or 0),
            filter_params,
        )

    def generate_chart_data(
        self,
        dataset_id: str,
        request: GenerateChartDataRequest,
    ) -> dict[str, Any]:
        """Build a structured, bounded chart specification and data points."""
        dataset = self._get_dataset(dataset_id)
        title = request.title.strip()
        if not title:
            raise InvalidAnalyticsRequestError("Chart title must not be blank.")
        x_column = self._resolve_column(dataset, request.x_column)
        x_name = str(x_column["name"])
        assumptions: list[str] = []
        limitations: list[str] = []

        if request.chart_type == "histogram":
            self._require_numeric(x_column)
            lo, hi, count, filter_params = self._chart_bounds(dataset, x_column, request.filters)
            if lo is None or hi is None or count == 0:
                raise InvalidAnalyticsRequestError(
                    "Histogram requires at least one non-null numeric value."
                )
            width = (hi - lo) / request.bins if hi != lo else 1.0
            relation = quote_identifier(relation_name_for_dataset(dataset.id))
            identifier = quote_identifier(x_name)
            filter_clause, filter_params = self._build_filters(dataset, request.filters)
            conditions = f"{identifier} IS NOT NULL"
            if filter_clause:
                conditions += " AND " + filter_clause.removeprefix(" WHERE ")
            sql = (
                f"SELECT LEAST(CAST(FLOOR((CAST({identifier} AS DOUBLE) - ?) / ?) AS INTEGER), ?) "
                f"AS bin_index, COUNT(*) AS count FROM {relation} "
                f"WHERE {conditions} GROUP BY 1 ORDER BY 1"
            )
            result = self._run_dataset_sql(
                dataset,
                sql,
                params=[lo, width, request.bins - 1] + filter_params,
            )
            points: list[dict[str, Any]] = []
            for row in result["rows"]:
                bin_index = int(row.get("bin_index") or 0)
                bucket = lo + bin_index * width if hi != lo else lo
                points.append(
                    {
                        "x": round(bucket, 6) if math.isfinite(bucket) else 0,
                        "y": row.get("count"),
                    }
                )
            return {
                "dataset_id": dataset.id,
                "chart_type": "histogram",
                "title": title,
                "x_label": x_name,
                "y_label": "count",
                "series": [{"name": "count", "data": points}],
                "data": points,
                "truncated": False,
                "assumptions": [
                    f"Histogram uses {request.bins} equal-width bins over non-null values.",
                    "Empty bins are omitted.",
                ],
                "limitations": limitations,
            }

        if request.chart_type == "scatter":
            if request.y_column is None:
                raise InvalidAnalyticsRequestError("Scatter charts require y_column.")
            y_column = self._resolve_column(dataset, request.y_column)
            self._require_numeric(x_column)
            self._require_numeric(y_column)
            relation = quote_identifier(relation_name_for_dataset(dataset.id))
            x_identifier = quote_identifier(x_name)
            y_identifier = quote_identifier(str(y_column["name"]))
            filter_clause, filter_params = self._build_filters(dataset, request.filters)
            conditions = f"{x_identifier} IS NOT NULL AND {y_identifier} IS NOT NULL"
            if filter_clause:
                conditions += " AND " + filter_clause.removeprefix(" WHERE ")
            sql = (
                f"SELECT CAST({x_identifier} AS DOUBLE) AS x, "
                f"CAST({y_identifier} AS DOUBLE) AS y FROM {relation} "
                f"WHERE {conditions} LIMIT {int(request.limit)}"
            )
            result = self._run_dataset_sql(dataset, sql, params=filter_params)
            points = [{"x": row.get("x"), "y": row.get("y")} for row in result["rows"]]
            if result["truncated"]:
                limitations.append(f"Scatter chart shows only the first {request.limit} rows.")
            assumptions.append("Scatter charts display bounded raw rows without aggregation.")
            return {
                "dataset_id": dataset.id,
                "chart_type": "scatter",
                "title": title,
                "x_label": x_name,
                "y_label": str(y_column["name"]),
                "series": [{"name": str(y_column["name"]), "data": points}],
                "data": points,
                "truncated": result["truncated"],
                "assumptions": assumptions,
                "limitations": limitations,
            }

        y_name: Optional[str] = None
        operation = request.aggregation
        if request.y_column is not None:
            y_column = self._resolve_column(dataset, request.y_column)
            y_name = str(y_column["name"])
            if operation in (None, "sum", "avg", "median", "min", "max"):
                self._require_numeric(y_column)
            operation = operation or "sum"
        else:
            operation = operation or "count"
            if operation != "count":
                raise InvalidAnalyticsRequestError(
                    f"Chart aggregation '{operation}' requires y_column."
                )

        used_keys: set[str] = set()
        if request.date_grain is not None:
            self._require_datetime(x_column)
            dimensions = self._build_dimensions(dataset, [], x_name, request.date_grain, used_keys)
        else:
            dimensions = self._build_dimensions(dataset, [x_name], None, None, used_keys)
        metrics = self._build_metrics(
            dataset,
            [
                AggregationMetric(
                    column=y_name,
                    operation=operation,
                    output_name="value",
                )
            ],
            used_keys,
        )
        y_key = metrics[0][1]
        x_key = dimensions[0][1]
        sort_column = y_key if request.sort in ("asc", "desc") else x_key
        sort_direction = request.sort if request.sort in ("asc", "desc") else "asc"
        sql, params, dimension_keys, metric_keys = self._build_aggregate_query(
            dataset,
            dimensions,
            metrics,
            request.filters,
            request.limit,
            sort_column,
            sort_direction,
        )
        result = self._run_dataset_sql(dataset, sql, params=params)
        points = [{"x": row.get(x_key), "y": row.get(y_key)} for row in result["rows"]]
        y_label = operation if y_name is None else f"{operation} of {y_name}"
        if request.date_grain is not None:
            x_label = f"{x_name} ({request.date_grain})"
        else:
            x_label = x_name
        assumptions.extend(
            [
                "Grouped chart values are computed over the selected dataset and filters.",
                "NULL x-axis values are excluded from grouped results.",
            ]
        )
        if result["truncated"]:
            limitations.append(f"Chart data is capped at {request.limit} groups.")
        if not points:
            limitations.append("No data matched the chart request.")
        return {
            "dataset_id": dataset.id,
            "chart_type": request.chart_type,
            "title": title,
            "x_label": x_label,
            "y_label": y_label,
            "series": [{"name": y_label, "data": points}],
            "data": points,
            "truncated": result["truncated"],
            "assumptions": assumptions,
            "limitations": limitations,
        }

    def analyze(self, dataset_id: str, request: DatasetAnalyzeRequest) -> dict[str, Any]:
        """Validate and dispatch a direct dataset analytics request."""
        parameters = dict(request.parameters)
        parameters["dataset_id"] = dataset_id
        try:
            if request.analysis_type == "aggregate":
                aggregate_request = AggregateDataRequest.model_validate(parameters)
                result = self.aggregate_data(dataset_id, aggregate_request)
            elif request.analysis_type == "anomalies":
                anomaly_request = DetectAnomaliesRequest.model_validate(parameters)
                result = self.detect_anomalies(dataset_id, anomaly_request)
            else:
                chart_request = GenerateChartDataRequest.model_validate(parameters)
                result = self.generate_chart_data(dataset_id, chart_request)
        except ValidationError as exc:
            errors = [
                {
                    "loc": ".".join(str(part) for part in error.get("loc", [])),
                    "msg": str(error.get("msg", "Invalid value.")),
                }
                for error in exc.errors()
            ]
            raise InvalidAnalyticsRequestError(
                "Invalid analytics parameters.",
                details={"errors": errors},
            ) from exc
        return {
            "dataset_id": dataset_id,
            "analysis_type": request.analysis_type,
            "result": result,
        }
