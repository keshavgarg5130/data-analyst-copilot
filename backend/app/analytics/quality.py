"""Data-quality metrics computed directly from stored datasets with DuckDB."""


from typing import Any, Literal, Optional, TypedDict

import duckdb

from app.analytics.engine import VIEW_NAME, ColumnProfile, quote_ident, to_json_value

HIGH_MISSING_RATIO = 0.2
IQR_MULTIPLIER = 1.5

Severity = Literal["info", "warning", "critical"]


class OutlierStats(TypedDict):
    lower_bound: Optional[float]
    upper_bound: Optional[float]
    outlier_count: int


class Finding(TypedDict):
    kind: str
    severity: Severity
    column: Optional[str]
    count: int
    message: str


def duplicate_row_count(con: duckdb.DuckDBPyConnection) -> int:
    """Count rows that are exact duplicates of an earlier row."""
    row = con.execute(
        f"SELECT (SELECT COUNT(*) FROM {VIEW_NAME}) - "
        f"(SELECT COUNT(*) FROM (SELECT DISTINCT * FROM {VIEW_NAME}))"
    ).fetchone()
    return int(row[0]) if row else 0


def iqr_outliers(con: duckdb.DuckDBPyConnection, column: str) -> OutlierStats:
    """Tukey-fence (1.5 x IQR) outlier detection for one numeric column."""
    q = quote_ident(column)
    quart = con.execute(
        f"SELECT quantile_cont({q}, 0.25), quantile_cont({q}, 0.75) FROM {VIEW_NAME}"
    ).fetchone()
    q1 = to_json_value(quart[0]) if quart else None
    q3 = to_json_value(quart[1]) if quart else None
    if not isinstance(q1, (int, float)) or not isinstance(q3, (int, float)):
        return OutlierStats(lower_bound=None, upper_bound=None, outlier_count=0)
    iqr = float(q3) - float(q1)
    lower = float(q1) - IQR_MULTIPLIER * iqr
    upper = float(q3) + IQR_MULTIPLIER * iqr
    row = con.execute(
        f"SELECT COUNT(*) FROM {VIEW_NAME} WHERE {q} < ? OR {q} > ?", [lower, upper]
    ).fetchone()
    return OutlierStats(
        lower_bound=lower, upper_bound=upper, outlier_count=int(row[0]) if row else 0
    )


def build_findings(
    row_count: int,
    duplicates: int,
    columns: list[ColumnProfile],
    outliers: dict[str, OutlierStats],
) -> list[Finding]:
    """Derive human-readable quality findings from measured statistics only."""
    findings: list[Finding] = []
    if duplicates > 0:
        findings.append(
            Finding(
                kind="duplicate_rows",
                severity="warning",
                column=None,
                count=duplicates,
                message=f"{duplicates} row(s) are exact duplicates of another row.",
            )
        )
    for col in columns:
        name = col["name"]
        nulls = col["null_count"]
        if row_count > 0 and nulls == row_count:
            findings.append(
                Finding(kind="empty_column", severity="critical", column=name, count=nulls,
                        message=f"Column '{name}' contains no values.")
            )
        elif row_count > 0 and nulls / row_count >= HIGH_MISSING_RATIO:
            pct = round(100 * nulls / row_count, 1)
            findings.append(
                Finding(kind="high_missing", severity="warning", column=name, count=nulls,
                        message=f"Column '{name}' is {pct}% missing.")
            )
        if row_count > 1 and col["distinct_count"] == 1:
            findings.append(
                Finding(kind="constant_column", severity="info", column=name, count=row_count,
                        message=f"Column '{name}' has a single constant value.")
            )
        stats = outliers.get(name)
        if stats and stats["outlier_count"] > 0:
            findings.append(
                Finding(
                    kind="iqr_outliers",
                    severity="warning",
                    column=name,
                    count=stats["outlier_count"],
                    message=(
                        f"{stats['outlier_count']} value(s) in '{name}' fall outside the "
                        f"1.5×IQR range [{stats['lower_bound']:.4g}, {stats['upper_bound']:.4g}]."
                    ),
                )
            )
    return findings


def numeric_columns(columns: list[ColumnProfile]) -> list[str]:
    return [c["name"] for c in columns if c["kind"] == "numeric"]


def compute_outliers(
    con: duckdb.DuckDBPyConnection, columns: list[ColumnProfile]
) -> dict[str, OutlierStats]:
    return {name: iqr_outliers(con, name) for name in numeric_columns(columns)}


__all__: list[Any] = [
    "Finding", "OutlierStats", "build_findings", "compute_outliers", "duplicate_row_count",
]
