"""Dataset ingestion, profiling, listing, deletion, and data-quality use cases."""


import json
import logging
import uuid
from pathlib import Path
from typing import BinaryIO, Optional

import duckdb
from sqlalchemy.orm import Session

from app.analytics import quality as quality_engine
from app.analytics.engine import (
    ColumnProfile,
    ingest_csv,
    open_dataset,
    profile_dataset,
    sample_rows,
)
from app.core.config import Settings
from app.core.exceptions import (
    AnalyticsExecutionError,
    DatasetNotFoundError,
    InvalidDatasetFileError,
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
)
from app.db.models import Dataset
from app.repositories.dataset_repo import DatasetRepository
from app.schemas.dataset import (
    ColumnProfileOut,
    ColumnQuality,
    DatasetDetail,
    DatasetListResponse,
    DatasetQualityResponse,
    DatasetSummary,
    QualityFinding,
)

logger = logging.getLogger(__name__)

SAMPLE_ROW_LIMIT = 20
CHUNK_SIZE = 1024 * 1024
ALLOWED_CONTENT_TYPES = {
    "",
    "text/csv",
    "application/csv",
    "text/plain",
    "application/vnd.ms-excel",
    "application/octet-stream",
    "text/x-csv",
    "application/x-csv",
    "text/comma-separated-values",
    "text/x-comma-separated-values",
}


def display_name(filename: str) -> str:
    """Derive a display name from an untrusted filename (never used in filesystem paths)."""
    stem = Path(filename.replace("\\", "/")).name
    if stem.lower().endswith(".csv"):
        stem = stem[:-4]
    stem = stem.strip()[:255]
    return stem or "dataset"


class DatasetService:
    """Coordinates upload storage, DuckDB profiling, and SQLite metadata."""

    def __init__(self, settings: Settings, db: Session) -> None:
        self._settings = settings
        self._db = db
        self._repo = DatasetRepository(db)

    # ---- storage helpers -------------------------------------------------
    def _csv_path(self, key: str) -> Path:
        return Path(self._settings.upload_dir) / f"{key}.csv"

    def parquet_path(self, dataset: Dataset) -> Path:
        return Path(self._settings.duckdb_dir) / f"{dataset.storage_key}.parquet"

    @staticmethod
    def columns_of(dataset: Dataset) -> list[ColumnProfile]:
        loaded: list[ColumnProfile] = json.loads(dataset.columns_json)
        return loaded

    def get_or_404(self, dataset_id: str) -> Dataset:
        dataset = self._repo.get(dataset_id)
        if dataset is None:
            raise DatasetNotFoundError(dataset_id)
        return dataset

    # ---- use cases -------------------------------------------------------
    def upload(
        self, filename: Optional[str], content_type: Optional[str], stream: BinaryIO
    ) -> DatasetDetail:
        """Validate, store, ingest, and profile one CSV upload."""
        if not filename or not filename.lower().endswith(".csv"):
            raise UnsupportedMediaTypeError()
        if (content_type or "").split(";")[0].strip().lower() not in ALLOWED_CONTENT_TYPES:
            raise UnsupportedMediaTypeError(
                f"Content type '{content_type}' is not accepted for CSV uploads."
            )

        self._settings.ensure_storage_directories()
        key = uuid.uuid4().hex
        csv_path = self._csv_path(key)
        parquet_path = Path(self._settings.duckdb_dir) / f"{key}.parquet"
        max_bytes = self._settings.max_upload_mb * 1024 * 1024
        written = 0
        try:
            with csv_path.open("wb") as out:
                while chunk := stream.read(CHUNK_SIZE):
                    written += len(chunk)
                    if written > max_bytes:
                        raise PayloadTooLargeError(self._settings.max_upload_mb)
                    out.write(chunk)
            if written == 0:
                raise InvalidDatasetFileError("The uploaded file is empty.")
            ingest_csv(csv_path, parquet_path)
            with open_dataset(parquet_path) as con:
                row_count, columns = profile_dataset(con)
                preview = sample_rows(con, SAMPLE_ROW_LIMIT)
            if row_count == 0:
                raise InvalidDatasetFileError("The CSV file contains a header but no data rows.")
        except BaseException:
            csv_path.unlink(missing_ok=True)
            parquet_path.unlink(missing_ok=True)
            raise

        dataset = Dataset(
            id=str(uuid.uuid4()),
            name=display_name(filename),
            original_filename=Path(filename.replace("\\", "/")).name[:255],
            file_format="csv",
            file_size_bytes=written,
            row_count=row_count,
            column_count=len(columns),
            columns_json=json.dumps(columns),
            storage_key=key,
        )
        try:
            self._repo.add(dataset)
            self._db.commit()
        except BaseException:
            self._db.rollback()
            csv_path.unlink(missing_ok=True)
            parquet_path.unlink(missing_ok=True)
            raise
        logger.info(
            "Dataset uploaded",
            extra={"extra_fields": {"dataset_id": dataset.id, "rows": row_count}},
        )
        return self._detail(dataset, columns, preview)

    def list_page(self, limit: int, offset: int) -> DatasetListResponse:
        items = [DatasetSummary.model_validate(d) for d in self._repo.list_page(limit, offset)]
        return DatasetListResponse(
            items=items, total=self._repo.count(), limit=limit, offset=offset
        )

    def get_detail(self, dataset_id: str) -> DatasetDetail:
        dataset = self.get_or_404(dataset_id)
        try:
            with open_dataset(self.parquet_path(dataset)) as con:
                preview = sample_rows(con, SAMPLE_ROW_LIMIT)
        except duckdb.Error as exc:
            raise AnalyticsExecutionError("Stored dataset could not be read.") from exc
        return self._detail(dataset, self.columns_of(dataset), preview)

    def delete(self, dataset_id: str) -> None:
        dataset = self.get_or_404(dataset_id)
        parquet = self.parquet_path(dataset)
        csv = self._csv_path(dataset.storage_key)
        self._repo.delete(dataset)
        self._db.commit()
        parquet.unlink(missing_ok=True)
        csv.unlink(missing_ok=True)

    def quality(self, dataset_id: str) -> DatasetQualityResponse:
        dataset = self.get_or_404(dataset_id)
        columns = self.columns_of(dataset)
        try:
            with open_dataset(self.parquet_path(dataset)) as con:
                duplicates = quality_engine.duplicate_row_count(con)
                outliers = quality_engine.compute_outliers(con, columns)
        except duckdb.Error as exc:
            raise AnalyticsExecutionError("Data-quality analysis failed.") from exc

        rows = dataset.row_count
        missing = sum(c["null_count"] for c in columns)
        total_cells = rows * len(columns)
        col_out: list[ColumnQuality] = []
        for c in columns:
            stats = outliers.get(c["name"])
            col_out.append(
                ColumnQuality(
                    name=c["name"],
                    dtype=c["dtype"],
                    kind=c["kind"],
                    null_count=c["null_count"],
                    null_pct=round(100 * c["null_count"] / rows, 2) if rows else 0.0,
                    distinct_count=c["distinct_count"],
                    outlier_count=stats["outlier_count"] if stats else None,
                    lower_bound=stats["lower_bound"] if stats else None,
                    upper_bound=stats["upper_bound"] if stats else None,
                )
            )
        findings = quality_engine.build_findings(rows, duplicates, columns, outliers)
        return DatasetQualityResponse(
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            row_count=rows,
            column_count=len(columns),
            duplicate_row_count=duplicates,
            missing_cell_count=missing,
            missing_cell_pct=round(100 * missing / total_cells, 2) if total_cells else 0.0,
            columns=col_out,
            findings=[QualityFinding(**f) for f in findings],
        )

    @staticmethod
    def _detail(
        dataset: Dataset, columns: list[ColumnProfile], preview: list[list[object]]
    ) -> DatasetDetail:
        summary = DatasetSummary.model_validate(dataset)
        return DatasetDetail(
            **summary.model_dump(),
            columns=[ColumnProfileOut(**c) for c in columns],
            sample_rows=preview,
        )
