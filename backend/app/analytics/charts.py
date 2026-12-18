"""Chart data aggregation over a single dataset view using validated column names."""


from typing import Any, Literal, Optional

import duckdb

from app.analytics.engine import VIEW_NAME, quote_ident, to_json_value

Aggregation = Literal["sum", "avg", "count", "min", "max", "ratio"]
TimeGrain = Literal["day", "week", "month", "quarter", "year"]

_GRAIN_FORMAT: dict[str, str] = {
    "day": "%Y-%m-%d",
    "week": "%Y-%m-%d",
    "month": "%Y-%m",
    "quarter": "%Y-%m",
    "year": "%Y",
}


def aggregate_expr(
    agg: Aggregation, y_field: Optional[str], denominator: Optional[str]
) -> str:
    """Build an aggregate SQL expression; callers must pre-validate column names."""
    if agg == "count":
        return f"COUNT({quote_ident(y_field)})" if y_field else "COUNT(*)"
    assert y_field is not None
    y = quote_ident(y_field)
    if agg == "ratio":
        assert denominator is not None
        return f"SUM({y}) / NULLIF(SUM({quote_ident(denominator)}), 0)"
    return f"{agg.upper()}({y})"


def _points(rows: Any) -> list[dict[str, Any]]:
    return [{"x": to_json_value(r[0]), "y": to_json_value(r[1])} for r in rows]


def by_category(
    con: duckdb.DuckDBPyConnection,
    x_field: str,
    agg_sql: str,
    limit: int,
    order_by_x: bool = False,
) -> tuple[list[dict[str, Any]], bool]:
    """Aggregate a metric per category, capped at ``limit`` groups.

    Default order is largest value first (bar/pie). ``order_by_x`` keeps groups in x order
    (line charts over non-temporal x such as an integer year).
    """
    x = quote_ident(x_field)
    order = f"{x}" if order_by_x else "y DESC NULLS LAST"
    rows = con.execute(
        f"SELECT CAST({x} AS VARCHAR) AS x, {agg_sql} AS y, {x} AS raw_x FROM {VIEW_NAME} "
        f"WHERE {x} IS NOT NULL GROUP BY {x} ORDER BY {order} LIMIT ?",
        [limit + 1],
    ).fetchall()
    return _points(rows[:limit]), len(rows) > limit


def by_time(
    con: duckdb.DuckDBPyConnection,
    x_field: str,
    agg_sql: str,
    grain: TimeGrain,
    limit: int,
) -> tuple[list[dict[str, Any]], bool]:
    """Aggregate a metric per time bucket; keeps the most recent ``limit`` buckets, oldest first."""
    x = quote_ident(x_field)
    fmt = _GRAIN_FORMAT[grain]  # KeyError guards against any unvalidated grain reaching SQL
    bucket = f"date_trunc('{grain}', CAST({x} AS TIMESTAMP))"
    rows = con.execute(
        f"SELECT strftime({bucket}, '{fmt}') AS x, {agg_sql} AS y FROM {VIEW_NAME} "
        f"WHERE {x} IS NOT NULL GROUP BY {bucket} ORDER BY {bucket} DESC LIMIT ?",
        [limit + 1],
    ).fetchall()
    return _points(list(reversed(rows[:limit]))), len(rows) > limit


def histogram(
    con: duckdb.DuckDBPyConnection, field: str, bins: int
) -> list[dict[str, Any]]:
    """Equal-width histogram of a numeric column; ``x`` is the bin label."""
    q = quote_ident(field)
    bounds = con.execute(
        f"SELECT MIN({q})::DOUBLE, MAX({q})::DOUBLE FROM {VIEW_NAME}"
    ).fetchone()
    if not bounds or bounds[0] is None or bounds[1] is None:
        return []
    lo, hi = float(bounds[0]), float(bounds[1])
    if lo == hi:
        row = con.execute(f"SELECT COUNT({q}) FROM {VIEW_NAME}").fetchone()
        return [{"x": f"{lo:.4g}", "y": int(row[0]) if row else 0, "start": lo, "end": hi}]
    width = (hi - lo) / bins
    rows = con.execute(
        f"SELECT LEAST(CAST(FLOOR(({q}::DOUBLE - ?) / ?) AS INTEGER), ?) AS b, COUNT(*) "
        f"FROM {VIEW_NAME} WHERE {q} IS NOT NULL GROUP BY b",
        [lo, width, bins - 1],
    ).fetchall()
    counts = {int(b): int(c) for b, c in rows}
    result: list[dict[str, Any]] = []
    for i in range(bins):
        start = lo + i * width
        end = lo + (i + 1) * width
        result.append(
            {"x": f"{start:.4g}–{end:.4g}", "y": counts.get(i, 0), "start": start, "end": end}
        )
    return result


def scatter(
    con: duckdb.DuckDBPyConnection, x_field: str, y_field: str, limit: int
) -> tuple[list[dict[str, Any]], bool]:
    """Return raw (x, y) numeric pairs, capped at ``limit`` points."""
    x, y = quote_ident(x_field), quote_ident(y_field)
    rows = con.execute(
        f"SELECT {x}::DOUBLE, {y}::DOUBLE FROM {VIEW_NAME} "
        f"WHERE {x} IS NOT NULL AND {y} IS NOT NULL LIMIT ?",
        [limit + 1],
    ).fetchall()
    return _points(rows[:limit]), len(rows) > limit
