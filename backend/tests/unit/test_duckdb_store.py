from pathlib import Path
from uuid import uuid4

import duckdb
import pandas as pd

from app.analytics.duckdb_store import (
    analytics_db_path,
    drop_dataset_table,
    materialize_dataframe,
    relation_name_for_dataset,
)


def test_materialize_and_drop_dataset_table(tmp_path: Path) -> None:
    dataset_id = str(uuid4())
    dataframe = pd.DataFrame({"a": [1, 2], "b": ["x", "y"]})

    relation_name = materialize_dataframe(str(tmp_path), dataset_id, dataframe)

    assert relation_name == relation_name_for_dataset(dataset_id)
    connection = duckdb.connect(str(analytics_db_path(str(tmp_path))))
    try:
        rows = connection.execute(f'SELECT a, b FROM "{relation_name}" ORDER BY a').fetchall()
        assert rows == [(1, "x"), (2, "y")]
    finally:
        connection.close()

    drop_dataset_table(str(tmp_path), dataset_id)

    connection = duckdb.connect(str(analytics_db_path(str(tmp_path))))
    try:
        tables = [
            row[0]
            for row in connection.execute("SELECT table_name FROM duckdb_tables()").fetchall()
        ]
        assert relation_name not in tables
    finally:
        connection.close()


def test_drop_dataset_table_is_noop_without_workspace(tmp_path: Path) -> None:
    drop_dataset_table(str(tmp_path / "missing"), str(uuid4()))
    assert not (tmp_path / "missing").exists()
