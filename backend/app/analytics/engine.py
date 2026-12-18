"""Isolated DuckDB helpers for ingesting, profiling, and querying stored datasets.

All SQL here is composed by the backend from validated column names (quoted with
``quote_ident``) and server-generated storage paths; no user or AI SQL is executed.
"""


import math
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal, Optional, TypedDict

import duckdb

from app.core.exceptions import InvalidDatasetFileError

ColumnKind = Literal["numeric", "temporal", "boolean", "text"]
VIEW_NAME = "ds"

_NUMERIC_PREFIXES = (
    "TINYINT", "SMALLINT", "INTEGER", "BIGINT", "HUGEINT", "UTINYINT", "USMALLINT",
    "UINTEGER", "UBIGINT", "UHUGEINT", "FLOAT", "DOUBLE", "DECIMAL", "REAL",
)
# TIME (time of day) is deliberately excluded: it cannot be bucketed by date_trunc.
_TEMPORAL_PREFIXES = ("DATE", "TIMESTAMP")


class ColumnProfile(TypedDict):
    name: str
    dtype: str
    kind: ColumnKind
    null_count: int
    distinct_count: int
    min: Optional[Any]
    max: Optional[Any]
    mean: Optional[float]


def quote_ident(name: str) -> str:
    """Quote an identifier for DuckDB, escaping embedded double quotes."""
    return '"' + name.replace('"', '""') + '"'


def classify_dtype(dtype: str) -> ColumnKind:
    """Map a DuckDB type name onto a coarse column kind used for chart/quality rules."""
    upper = dtype.upper()
    if upper.startswith(_NUMERIC_PREFIXES):
        return "numeric"
    if upper.startswith(_TEMPORAL_PREFIXES):
        return "temporal"
    if upper == "BOOLEAN":
        return "boolean"
    return "text"


def to_json_value(value: Any) -> Any:
    """Convert DuckDB result values into JSON-safe primitives."""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, Decimal):
        value = float(value)
    if isinstance(value, float):
        return None if math.isnan(value) or math.isinf(value) else value
    if isinstance(value, int):
        return value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def _connect() -> duckdb.DuckDBPyConnection:
    return duckdb.connect(database=":memory:", config={"threads": 2, "memory_limit": "1GB"})


@contextmanager
def open_dataset(parquet_path: Path) -> Iterator[duckdb.DuckDBPyConnection]:
    """Open an in-memory DuckDB connection with the dataset registered as view ``ds``."""
    con = _connect()
    try:
        con.read_parquet(str(parquet_path)).create_view(VIEW_NAME)
        yield con
    finally:
        con.close()


def ingest_csv(csv_path: Path, parquet_path: Path) -> None:
    """Parse a CSV with DuckDB type inference and persist it as Parquet."""
    con = _connect()
    try:
        relation = con.read_csv(str(csv_path))
        if len(relation.columns) == 0:
            raise InvalidDatasetFileError("The CSV file has no columns.")
        relation.write_parquet(str(parquet_path))
    except duckdb.Error as exc:
        raise InvalidDatasetFileError("The file could not be parsed as CSV.") from exc
    finally:
        con.close()


def profile_dataset(con: duckdb.DuckDBPyConnection) -> tuple[int, list[ColumnProfile]]:
    """Compute exact row count and per-column null/distinct/min/max/mean statistics."""
    described = con.execute(f"DESCRIBE {VIEW_NAME}").fetchall()
    row = con.execute(f"SELECT COUNT(*) FROM {VIEW_NAME}").fetchone()
    row_count = int(row[0]) if row else 0
    profiles: list[ColumnProfile] = []
    for col_name, dtype, *_ in described:
        name = str(col_name)
        kind = classify_dtype(str(dtype))
        q = quote_ident(name)
        mean_expr = f"AVG({q})" if kind == "numeric" else "NULL"
        minmax = kind in ("numeric", "temporal")
        stats = con.execute(
            f"SELECT COUNT(*) - COUNT({q}), COUNT(DISTINCT {q}), "
            f"{f'MIN({q})' if minmax else 'NULL'}, {f'MAX({q})' if minmax else 'NULL'}, "
            f"{mean_expr} FROM {VIEW_NAME}"
        ).fetchone()
        assert stats is not None
        mean_val = to_json_value(stats[4])
        profiles.append(
            ColumnProfile(
                name=name,
                dtype=str(dtype),
                kind=kind,
                null_count=int(stats[0]),
                distinct_count=int(stats[1]),
                min=to_json_value(stats[2]),
                max=to_json_value(stats[3]),
                mean=float(mean_val) if isinstance(mean_val, (int, float)) else None,
            )
        )
    return row_count, profiles


def sample_rows(con: duckdb.DuckDBPyConnection, limit: int) -> list[list[Any]]:
    """Return the first ``limit`` rows as JSON-safe lists."""
    rows = con.execute(f"SELECT * FROM {VIEW_NAME} LIMIT ?", [limit]).fetchall()
    return [[to_json_value(v) for v in r] for r in rows]
