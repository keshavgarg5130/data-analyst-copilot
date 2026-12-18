import pytest

from app.analytics.sql_safety import UnsafeQueryError, validate_readonly_sql

ALLOWED = {"ds_a", "ds_b"}


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM ds_a",
        "select region, sum(v) from ds_a group by 1 order by 2 desc limit 5;",
        "WITH t AS (SELECT * FROM ds_a) SELECT count(*) FROM t JOIN ds_b USING (k)",
        "SELECT * FROM ds_a UNION ALL SELECT * FROM ds_b",
        "SELECT x FROM ds_a WHERE x IN (SELECT x FROM ds_b)",
    ],
)
def test_validate_readonly_sql_allows_selects_over_allowed_tables(sql: str) -> None:
    assert validate_readonly_sql(sql, ALLOWED)


@pytest.mark.parametrize(
    ("sql", "reason"),
    [
        ("DROP TABLE ds_a", "read-only"),
        ("DELETE FROM ds_a", "read-only"),
        ("INSERT INTO ds_a VALUES (1)", "read-only"),
        ("CREATE TABLE x AS SELECT 1", "read-only"),
        ("COPY ds_a TO 'out.csv'", "read-only"),
        ("ATTACH 'other.db'", "read-only"),
        ("INSTALL httpfs", "read-only"),
        ("PRAGMA version", "read-only"),
        ("SET enable_external_access = true", "read-only"),
        ("SELECT 1; SELECT 2", "one SQL statement"),
        ("SELECT * FROM read_csv('/etc/passwd')", "Table functions"),
        ("SELECT * FROM duckdb_settings()", "Table functions"),
        ("SELECT getenv('HOME')", "getenv"),
        ("SELECT * FROM secrets", "not available"),
        ("SELECT * FROM 'data.csv'", "not available"),
        ("SELECT * FROM main.ds_a", "Qualified"),
        ("", "empty"),
        ("SELEC * FRM", "parsed"),
    ],
)
def test_validate_readonly_sql_rejects_unsafe_sql(sql: str, reason: str) -> None:
    with pytest.raises(UnsafeQueryError, match=reason):
        validate_readonly_sql(sql, ALLOWED)
