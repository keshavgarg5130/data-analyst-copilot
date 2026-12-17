from pathlib import Path
from uuid import uuid4

import pandas as pd
import pytest

from app.analytics.duckdb_runner import (
    quote_identifier,
    run_readonly_query,
    validate_readonly_sql,
)
from app.analytics.duckdb_store import analytics_db_path, materialize_dataframe
from app.core.exceptions import QueryExecutionError, QueryTimeoutError, UnsafeQueryError


@pytest.fixture()
def duckdb_dir(tmp_path: Path) -> tuple[str, str]:
    duckdb_dir = str(tmp_path / "duckdb")
    dataset_id = str(uuid4())
    dataframe = pd.DataFrame(
        {
            "region": ["West", "East", "West"],
            "amount": [10.0, 20.0, 30.0],
        }
    )
    relation = materialize_dataframe(duckdb_dir, dataset_id, dataframe)
    return duckdb_dir, relation


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM ds_allowed",
        "WITH filtered AS (SELECT * FROM ds_allowed WHERE amount > 1) SELECT * FROM filtered",
        "SELECT region, SUM(amount) FROM ds_allowed GROUP BY region",
        "SELECT region FROM ds_allowed UNION ALL SELECT region FROM ds_allowed",
        "SELECT * FROM (SELECT region FROM ds_allowed) AS sub",
        "SELECT * FROM ds_allowed WHERE amount > ?",
    ],
)
def test_validate_readonly_sql_accepts_safe_select_queries(sql: str) -> None:
    validate_readonly_sql(sql, ["ds_allowed"], allow_placeholders=sql.endswith("?"))


@pytest.mark.parametrize(
    "sql",
    [
        "",
        "   ",
        "SELECT * FROM ds_allowed; SELECT 1",
        "DROP TABLE ds_allowed",
        "INSERT INTO ds_allowed VALUES ('x', 1)",
        "UPDATE ds_allowed SET amount = 0",
        "DELETE FROM ds_allowed",
        "CREATE TABLE other AS SELECT * FROM ds_allowed",
        "ALTER TABLE ds_allowed ADD COLUMN x INT",
        "COPY ds_allowed TO '/tmp/out.csv'",
        "ATTACH 'other.duckdb' AS other",
        "DETACH other",
        "INSTALL httpfs",
        "LOAD httpfs",
        "PRAGMA version",
        "SET threads = 4",
        "CALL duckdb_tables()",
        "SELECT * INTO new_table FROM ds_allowed",
        "SELECT * FROM ds_other",
        "SELECT * FROM main.ds_allowed",
        "SELECT * FROM information_schema.tables",
        "SELECT * FROM read_csv('/etc/passwd')",
        "SELECT * FROM read_csv_auto('/etc/passwd')",
        "SELECT * FROM glob('*')",
        "SELECT * FROM duckdb_tables()",
        "SELECT getenv('HOME')",
        "SELECT current_setting('threads')",
        "SELECT * FROM ds_allowed WHERE ",
        "SELECT * FROM ds_allowed WHERE amount = ?",
    ],
)
def test_validate_readonly_sql_rejects_unsafe_or_scoped_queries(sql: str) -> None:
    with pytest.raises(UnsafeQueryError) as exc_info:
        validate_readonly_sql(sql, ["ds_allowed"])

    assert exc_info.value.code == "UNSAFE_QUERY"
    assert exc_info.value.status_code == 422


def test_validate_readonly_sql_accepts_cte_shadowing_only_allowlisted_relations() -> None:
    validate_readonly_sql(
        "WITH ds_allowed AS (SELECT 1 AS value) SELECT * FROM ds_allowed",
        ["ds_allowed"],
    )


def test_validate_readonly_sql_rejects_cte_with_unauthorized_relation() -> None:
    with pytest.raises(UnsafeQueryError):
        validate_readonly_sql(
            "WITH x AS (SELECT * FROM ds_other) SELECT * FROM x",
            ["ds_allowed"],
        )


def test_quote_identifier_rejects_control_characters() -> None:
    assert quote_identifier('a"b') == '"a""b"'
    with pytest.raises(UnsafeQueryError):
        quote_identifier("bad\nname")


def test_run_readonly_query_returns_bounded_json_safe_rows(duckdb_dir: tuple[str, str]) -> None:
    duckdb_dir_path, relation = duckdb_dir
    result = run_readonly_query(
        duckdb_dir_path,
        f'SELECT "region", "amount" FROM "{relation}" ORDER BY "amount"',
        [relation],
        max_rows=2,
        timeout_seconds=5,
    )

    assert result["columns"] == ["region", "amount"]
    assert result["rows"] == [
        {"region": "West", "amount": 10.0},
        {"region": "East", "amount": 20.0},
    ]
    assert result["row_count"] == 2
    assert result["truncated"] is True


def test_run_readonly_query_supports_bound_parameters(duckdb_dir: tuple[str, str]) -> None:
    duckdb_dir_path, relation = duckdb_dir
    result = run_readonly_query(
        duckdb_dir_path,
        f'SELECT COUNT(*) AS count FROM "{relation}" WHERE "region" = ?',
        [relation],
        params=["West"],
        allow_placeholders=True,
    )

    assert result["rows"] == [{"count": 2}]


def test_run_readonly_query_rejects_unauthorized_sql_before_execution(
    duckdb_dir: tuple[str, str],
) -> None:
    duckdb_dir_path, relation = duckdb_dir
    with pytest.raises(UnsafeQueryError):
        run_readonly_query(
            duckdb_dir_path,
            "SELECT * FROM read_csv('/etc/passwd')",
            [relation],
        )


def test_run_readonly_query_sanitizes_execution_errors(duckdb_dir: tuple[str, str]) -> None:
    duckdb_dir_path, relation = duckdb_dir
    with pytest.raises(QueryExecutionError) as exc_info:
        run_readonly_query(
            duckdb_dir_path,
            f'SELECT "missing_column" FROM "{relation}"',
            [relation],
        )

    assert exc_info.value.code == "QUERY_EXECUTION_ERROR"
    assert str(duckdb_dir_path) not in exc_info.value.message


def test_run_readonly_query_interrupts_long_queries(duckdb_dir: tuple[str, str]) -> None:
    duckdb_dir_path, relation = duckdb_dir
    with pytest.raises(QueryTimeoutError) as exc_info:
        run_readonly_query(
            duckdb_dir_path,
            "WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM t "
            "WHERE n < 1000000000) SELECT COUNT(*) FROM t",
            [relation],
            timeout_seconds=0.05,
        )

    assert exc_info.value.code == "QUERY_TIMEOUT"
    assert exc_info.value.status_code == 504


def test_run_readonly_query_missing_workspace(tmp_path: Path) -> None:
    with pytest.raises(QueryExecutionError):
        run_readonly_query(
            str(tmp_path / "missing"),
            "SELECT 1",
            ["ds_allowed"],
        )
    assert not analytics_db_path(str(tmp_path / "missing")).exists()
