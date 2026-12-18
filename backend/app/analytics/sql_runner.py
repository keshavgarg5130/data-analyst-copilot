"""Sandboxed execution of validated read-only SQL over a session's datasets."""

import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import duckdb

from app.analytics.engine import quote_ident, to_json_value


class QueryTimeoutError(RuntimeError):
    """Raised when a query exceeds the configured timeout."""


def relation_name(dataset_id: str) -> str:
    """Stable SQL table name for a dataset (exposed to the model)."""
    return f"ds_{dataset_id.replace('-', '')}"


@contextmanager
def sandbox(relations: dict[str, Path]) -> Iterator[duckdb.DuckDBPyConnection]:
    """In-memory DuckDB holding only the given datasets, with file/network access disabled.

    Data is copied into memory tables *before* external access is turned off and the
    configuration is locked, so queries cannot read any other file or change settings.
    """
    con = duckdb.connect(":memory:", config={"threads": 2, "memory_limit": "1GB"})
    try:
        for name, path in relations.items():
            con.execute(
                f"CREATE TABLE {quote_ident(name)} AS SELECT * FROM read_parquet(?)", [str(path)]
            )
        con.execute("SET enable_external_access = false")
        con.execute("SET lock_configuration = true")
        yield con
    finally:
        con.close()


def run_query(
    con: duckdb.DuckDBPyConnection, sql: str, max_rows: int, timeout_seconds: float
) -> dict[str, Any]:
    """Execute SQL with a row cap and an interrupt-based timeout."""
    timer = threading.Timer(timeout_seconds, con.interrupt)
    started = time.monotonic()
    timer.start()
    try:
        cursor = con.execute(sql)
        rows = cursor.fetchmany(max_rows + 1)
        description = cursor.description or []
    except duckdb.InterruptException as exc:
        raise QueryTimeoutError(f"Query exceeded {timeout_seconds}s.") from exc
    finally:
        timer.cancel()
    columns = [{"name": str(d[0]), "dtype": str(d[1])} for d in description]
    return {
        "columns": columns,
        "rows": [[to_json_value(v) for v in r] for r in rows[:max_rows]],
        "row_count": min(len(rows), max_rows),
        "truncated": len(rows) > max_rows,
        "duration_ms": int((time.monotonic() - started) * 1000),
    }
