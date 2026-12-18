"""Read-only SQL validation for AI-generated queries (defense in depth, see ADR-0005).

Layers:
1. DuckDB's parser serializes only single SELECT statements (DDL/DML/PRAGMA/COPY/ATTACH fail).
2. The parsed AST may reference only allowlisted relations (plus its own CTE names),
   unqualified, and no table functions (read_csv, read_parquet, glob, duckdb_* ...).
3. Scalar functions with external or environment side effects are denied.
4. Execution happens on a connection with external access disabled and locked config.
"""

import json
from typing import Any

import duckdb

MAX_SQL_CHARS = 10000

DENIED_FUNCTIONS = {
    "getenv", "current_setting", "read_text", "read_blob", "read_csv", "read_csv_auto",
    "read_parquet", "read_json", "read_json_auto", "read_ndjson", "glob", "parquet_scan",
    "sniff_csv", "query", "query_table",
}


class UnsafeQueryError(ValueError):
    """Raised when SQL is not a single read-only query over allowed relations."""


def _walk(node: Any, visit: Any) -> None:
    if isinstance(node, dict):
        visit(node)
        for value in node.values():
            _walk(value, visit)
    elif isinstance(node, list):
        for value in node:
            _walk(value, visit)


def validate_readonly_sql(sql: str, allowed_relations: set[str]) -> str:
    """Return the trimmed SQL if safe; raise ``UnsafeQueryError`` with a model-readable reason."""
    text = sql.strip().rstrip(";").strip()
    if not text:
        raise UnsafeQueryError("SQL is empty.")
    if len(text) > MAX_SQL_CHARS:
        raise UnsafeQueryError(f"SQL exceeds {MAX_SQL_CHARS} characters.")

    con = duckdb.connect(":memory:")
    try:
        raw = con.execute("SELECT json_serialize_sql(?)", [text]).fetchone()
    except duckdb.Error as exc:
        raise UnsafeQueryError(f"SQL could not be parsed: {exc}") from exc
    finally:
        con.close()
    ast: dict[str, Any] = json.loads(raw[0]) if raw else {"error": True}
    if ast.get("error"):
        message = str(ast.get("error_message", "invalid SQL"))
        if "Only SELECT" in message:
            raise UnsafeQueryError("Only a single read-only SELECT/WITH query is allowed.")
        raise UnsafeQueryError(f"SQL could not be parsed: {message}")
    statements: list[Any] = list(ast.get("statements") or [])
    if len(statements) != 1:
        raise UnsafeQueryError("Exactly one SQL statement is allowed.")

    cte_names: set[str] = set()
    tables: list[dict[str, Any]] = []
    problems: list[str] = []

    def visit(node: dict[str, Any]) -> None:
        cte_map = node.get("cte_map")
        if isinstance(cte_map, dict):
            for entry in cte_map.get("map", []):
                if isinstance(entry, dict) and isinstance(entry.get("key"), str):
                    cte_names.add(entry["key"].lower())
        node_type = node.get("type")
        if node_type == "BASE_TABLE":
            tables.append(node)
        elif node_type == "TABLE_FUNCTION":
            problems.append("Table functions are not allowed; query the dataset tables directly.")
        elif node_type == "FUNCTION" or node.get("class") == "FUNCTION":
            name = str(node.get("function_name", "")).lower()
            if name in DENIED_FUNCTIONS:
                problems.append(f"Function '{name}' is not allowed.")

    _walk(statements[0], visit)
    if problems:
        raise UnsafeQueryError(problems[0])
    allowed = {r.lower() for r in allowed_relations}
    for table in tables:
        name = str(table.get("table_name", "")).lower()
        if table.get("schema_name") or table.get("catalog_name"):
            raise UnsafeQueryError(f"Qualified table names are not allowed ('{name}').")
        if name not in allowed and name not in cte_names:
            raise UnsafeQueryError(
                f"Table '{name}' is not available. Allowed tables: {', '.join(sorted(allowed))}."
            )
    return text
