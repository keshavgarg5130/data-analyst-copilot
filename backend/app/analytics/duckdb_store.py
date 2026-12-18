import uuid
from pathlib import Path

import duckdb
import pandas as pd

_ANALYTICS_DB_FILENAME = "analytics.duckdb"
_INGEST_VIEW_NAME = "_dataset_ingest_frame"


def relation_name_for_dataset(dataset_id: str) -> str:
    """Return a deterministic DuckDB table name scoped to a dataset UUID."""
    parsed = uuid.UUID(str(dataset_id))
    return f"ds_{parsed.hex}"


def analytics_db_path(duckdb_dir: str) -> Path:
    """Return the path to the persistent DuckDB analytics workspace file."""
    return Path(duckdb_dir) / _ANALYTICS_DB_FILENAME


def materialize_dataframe(duckdb_dir: str, dataset_id: str, dataframe: pd.DataFrame) -> str:
    """Materialize a parsed dataset dataframe as a DuckDB table for future analytics."""
    Path(duckdb_dir).mkdir(parents=True, exist_ok=True)
    relation_name = relation_name_for_dataset(dataset_id)
    connection = duckdb.connect(str(analytics_db_path(duckdb_dir)))
    try:
        connection.register(_INGEST_VIEW_NAME, dataframe)
        connection.execute(
            f'CREATE OR REPLACE TABLE "{relation_name}" AS SELECT * FROM {_INGEST_VIEW_NAME}'
        )
        connection.unregister(_INGEST_VIEW_NAME)
    finally:
        connection.close()
    return relation_name


def drop_dataset_table(duckdb_dir: str, dataset_id: str) -> None:
    """Drop a dataset's materialized DuckDB table when its workspace exists."""
    db_path = analytics_db_path(duckdb_dir)
    if not db_path.is_file():
        return
    relation_name = relation_name_for_dataset(dataset_id)
    connection = duckdb.connect(str(db_path))
    try:
        connection.execute(f'DROP TABLE IF EXISTS "{relation_name}"')
    finally:
        connection.close()
