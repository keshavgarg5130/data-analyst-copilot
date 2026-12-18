import math
import threading
from collections.abc import Sequence
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional, TypedDict

import duckdb
import sqlglot
from sqlglot import exp

from app.core.exceptions import QueryExecutionError, QueryTimeoutError, UnsafeQueryError

_ALLOWED_ROOTS = (exp.Select, exp.Union, exp.Intersect, exp.Except)
_FORBIDDEN_NODE_TYPES = tuple(
    node_type
    for node_type in (
        getattr(exp, name, None)
        for name in (
            "Insert",
            "Update",
            "Delete",
            "Drop",
            "Create",
            "Alter",
            "Copy",
            "Attach",
            "Detach",
            "Install",
            "Set",
            "Pragma",
            "Command",
            "Transaction",
            "Commit",
            "Rollback",
            "Merge",
            "Grant",
            "Revoke",
            "Use",
            "Into",
        )
    )
    if isinstance(node_type, type)
)
_FORBIDDEN_FUNCTION_NAMES = {
    "glob",
    "getenv",
    "current_setting",
    "sniff_csv",
    "which_secret",
    "query",
    "query_table",
    "httpfs",
    "read_blob",
    "read_text",
    "parquet_metadata",
    "parquet_schema",
    "parquet_file_metadata",
    "parquet_kv_metadata",
    "sqlite_scan",
    "sqlite_attach",
    "postgres_scan",
    "postgres_attach",
    "mysql_scan",
    "mysql_attach",
    "iceberg_scan",
    "iceberg_attach",
    "iceberg_metadata",
    "delta_scan",
}
_FORBIDDEN_FUNCTION_PREFIXES = (
    "read_",
    "duckdb_",
    "pragma_",
    "iceberg_",
    "delta_",
    "parquet_",
    "postgres_",
    "mysql_",
    "sqlite_",
)
_FORBIDDEN_FUNCTION_SUFFIXES = ("_scan", "_attach")

_DUCKDB_SAFE_CONFIG: dict[str, Any] = {
    "enable_external_access": False,
    "memory_limit": "512MB",
    "threads": "2",
}


class QueryResult(TypedDict):
    """JSON-safe tabular result returned by the read-only DuckDB runner."""

    columns: list[str]
    rows: list[dict[str, Any]]
    row_count: int
    truncated: bool


def quote_identifier(identifier: str) -> str:
    """Quote a DuckDB identifier after rejecting control characters."""
    if not identifier or any(ord(char) < 32 for char in identifier):
        raise UnsafeQueryError("Identifier is not valid for analytical SQL.")
    return '"' + identifier.replace('"', '""') + '"'


def _function_name(function: exp.Func) -> str:
    """Extract a normalized function name for validator blocklist checks."""
    if isinstance(function, exp.Anonymous):
        return str(function.name).lower()
    try:
        return str(function.sql_name()).lower()
    except AttributeError:
        return type(function).__name__.lower()


def validate_readonly_sql(
    sql: str,
    allowed_relations: Sequence[str],
    *,
    allow_placeholders: bool = False,
) -> exp.Expression:
    """Validate that SQL is a single read-only query over allowlisted relations."""
    if not isinstance(sql, str) or not sql.strip():
        raise UnsafeQueryError("SQL query must not be empty.")

    try:
        parsed_statements = [
            statement for statement in sqlglot.parse(sql, read="duckdb") if statement is not None
        ]
    except Exception as exc:
        raise UnsafeQueryError("SQL query could not be parsed safely.") from exc

    if len(parsed_statements) != 1:
        raise UnsafeQueryError("Only one read-only SQL statement is allowed.")

    statement = parsed_statements[0]
    if not isinstance(statement, _ALLOWED_ROOTS):
        raise UnsafeQueryError("Only read-only SELECT queries are allowed.")

    for node in statement.walk():
        if isinstance(node, _FORBIDDEN_NODE_TYPES):
            raise UnsafeQueryError("The SQL query contains a forbidden operation.")
        if isinstance(node, exp.Placeholder) and not allow_placeholders:
            raise UnsafeQueryError("SQL parameters are not permitted in raw queries.")

    allowed_lower = {name.lower() for name in allowed_relations}
    cte_names = {cte.alias_or_name.lower() for cte in statement.find_all(exp.CTE)}

    for table in statement.find_all(exp.Table):
        if not isinstance(table.this, exp.Identifier):
            raise UnsafeQueryError("Table functions and external sources are not allowed.")
        if table.db or table.catalog:
            raise UnsafeQueryError("Cross-database or cross-schema references are not allowed.")
        table_name = table.name.lower()
        if table_name not in allowed_lower and table_name not in cte_names:
            raise UnsafeQueryError("The SQL query references an unauthorized dataset.")

    for function in statement.find_all(exp.Func):
        name = _function_name(function)
        if (
            name in _FORBIDDEN_FUNCTION_NAMES
            or name.startswith(_FORBIDDEN_FUNCTION_PREFIXES)
            or name.endswith(_FORBIDDEN_FUNCTION_SUFFIXES)
        ):
            raise UnsafeQueryError("The SQL query uses a forbidden function.")

    return statement


def _json_safe(value: Any) -> Any:
    """Convert DuckDB result scalars into JSON-serializable primitives."""
    if value is None or isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, Decimal):
        numeric = float(value)
        return numeric if math.isfinite(numeric) else None
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, (bytes, bytearray)):
        return f"<binary:{len(value)} bytes>"
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    return str(value)


def run_readonly_query(
    duckdb_dir: str,
    sql: str,
    allowed_relations: Sequence[str],
    *,
    params: Optional[Sequence[Any]] = None,
    max_rows: int = 1000,
    timeout_seconds: int = 15,
    allow_placeholders: bool = False,
) -> QueryResult:
    """Execute validated read-only SQL in an isolated DuckDB connection."""
    validate_readonly_sql(sql, allowed_relations, allow_placeholders=allow_placeholders)
    db_path = Path(duckdb_dir) / "analytics.duckdb"
    if not db_path.is_file():
        raise QueryExecutionError("No analytical workspace is available for this dataset.")

    connection: Optional[duckdb.DuckDBPyConnection] = None
    timed_out = {"value": False}
    timer: Optional[threading.Timer] = None
    try:
        connection = duckdb.connect(
            str(db_path),
            read_only=True,
            config=_DUCKDB_SAFE_CONFIG,
        )

        def interrupt_query() -> None:
            timed_out["value"] = True
            if connection is not None:
                try:
                    connection.interrupt()
                except Exception:
                    pass

        timer = threading.Timer(float(timeout_seconds), interrupt_query)
        timer.daemon = True
        timer.start()

        cursor = connection.execute(sql, list(params) if params is not None else [])
        if cursor.description is None:
            return {"columns": [], "rows": [], "row_count": 0, "truncated": False}
        columns = [str(column[0]) for column in cursor.description]
        raw_rows = cursor.fetchmany(max_rows + 1)
        truncated = len(raw_rows) > max_rows
        bounded_rows = raw_rows[:max_rows]
        rows: list[dict[str, Any]] = []
        for raw_row in bounded_rows:
            row: dict[str, Any] = {}
            for column_name, cell in zip(columns, raw_row):
                row[column_name] = _json_safe(cell)
            rows.append(row)
        return {
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
            "truncated": truncated,
        }
    except UnsafeQueryError:
        raise
    except Exception as exc:
        if timed_out["value"] or isinstance(exc, TimeoutError):
            raise QueryTimeoutError() from exc
        raise QueryExecutionError("The analytical query could not be executed.") from exc
    finally:
        if timer is not None:
            timer.cancel()
        if connection is not None:
            try:
                connection.close()
            except Exception:
                pass
