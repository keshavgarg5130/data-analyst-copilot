import logging
import uuid
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Optional, cast

from anyio import to_thread
from sqlalchemy.orm import Session

from app.analytics.csv_ingestion import parse_csv_bytes
from app.analytics.duckdb_store import drop_dataset_table, materialize_dataframe
from app.analytics.profiler import profile_dataframe
from app.core.config import Settings
from app.core.exceptions import (
    AppError,
    DatasetNotFoundError,
    InvalidDatasetFileError,
    PayloadTooLargeError,
    UnsupportedFileTypeError,
)
from app.db.models.dataset import Dataset
from app.repositories.dataset_repository import DatasetRepository
from app.schemas.dataset import DatasetDetailResponse, DatasetListResponse, DatasetSummaryResponse

logger = logging.getLogger(__name__)


class DatasetService:
    """Orchestrates CSV dataset ingestion, profiling, persistence, and cleanup."""

    def __init__(self, settings: Settings, db_session: Session) -> None:
        self._settings = settings
        self._db_session = db_session
        self._repository = DatasetRepository(db_session)
        self._upload_dir = Path(settings.upload_dir)

    def list_datasets(self, limit: int, offset: int) -> DatasetListResponse:
        """Return a bounded page of registered datasets and the total count."""
        datasets = self._repository.list_datasets(limit=limit, offset=offset)
        total = self._repository.count()
        return DatasetListResponse(
            items=[DatasetSummaryResponse.model_validate(dataset) for dataset in datasets],
            total=total,
            limit=limit,
            offset=offset,
        )

    def get_dataset(self, dataset_id: uuid.UUID) -> DatasetDetailResponse:
        """Retrieve dataset metadata and profile, raising when not found."""
        dataset_id_str = str(dataset_id)
        dataset = self._repository.get_by_id(dataset_id_str)
        if dataset is None:
            raise DatasetNotFoundError(dataset_id_str)
        return DatasetDetailResponse.model_validate(dataset)

    async def upload_dataset(
        self,
        filename: Optional[str],
        chunks: AsyncIterator[bytes],
    ) -> DatasetDetailResponse:
        """Stream, validate, profile, persist, and materialize an uploaded CSV dataset."""
        original_filename = self._sanitize_filename(filename)
        self._upload_dir.mkdir(parents=True, exist_ok=True)
        upload_root = self._upload_dir.resolve()
        temp_path = upload_root / f".upload-{uuid.uuid4().hex}.tmp"

        dataset_id_str = str(uuid.uuid4())
        stored_filename = f"{dataset_id_str}.csv"
        final_path: Optional[Path] = None
        duckdb_created = False

        try:
            total_bytes = 0
            with temp_path.open("wb") as handle:
                async for chunk in chunks:
                    if not chunk:
                        continue
                    total_bytes += len(chunk)
                    if total_bytes > self._settings.max_upload_bytes:
                        raise PayloadTooLargeError(self._settings.max_upload_mb)
                    handle.write(chunk)

            if total_bytes == 0:
                raise InvalidDatasetFileError("Uploaded file is empty.")

            raw_bytes = temp_path.read_bytes()
            parsed = await to_thread.run_sync(
                lambda: parse_csv_bytes(
                    raw_bytes,
                    max_rows=self._settings.max_dataset_rows,
                    max_columns=self._settings.max_dataset_columns,
                )
            )
            profile = await to_thread.run_sync(lambda: profile_dataframe(parsed.dataframe))

            candidate_path = (upload_root / stored_filename).resolve()
            if candidate_path.parent != upload_root:
                raise InvalidDatasetFileError("Failed to generate a safe storage path.")
            final_path = candidate_path
            final_path.write_text(parsed.normalized_content, encoding="utf-8")

            await to_thread.run_sync(
                lambda: materialize_dataframe(
                    self._settings.duckdb_dir,
                    dataset_id_str,
                    parsed.dataframe,
                )
            )
            duckdb_created = True

            columns: list[dict[str, Any]] = [
                {
                    "name": str(column["name"]),
                    "dtype": str(column["dtype"]),
                    "semantic_type": str(column["semantic_type"]),
                }
                for column in profile["columns"]
            ]
            dataset = Dataset(
                id=dataset_id_str,
                filename=original_filename,
                stored_filename=stored_filename,
                file_path=str(final_path),
                file_size=total_bytes,
                row_count=int(profile["row_count"]),
                column_count=int(profile["column_count"]),
                columns=columns,
                profile=cast(dict[str, Any], profile),
            )
            self._repository.add(dataset)
            self._db_session.commit()
            self._db_session.refresh(dataset)
            logger.info(
                "Dataset uploaded",
                extra={
                    "extra_fields": {
                        "dataset_id": dataset_id_str,
                        "row_count": dataset.row_count,
                        "column_count": dataset.column_count,
                        "file_size": dataset.file_size,
                    }
                },
            )
            return DatasetDetailResponse.model_validate(dataset)
        except Exception:
            self._db_session.rollback()
            if duckdb_created:
                try:
                    drop_dataset_table(self._settings.duckdb_dir, dataset_id_str)
                except Exception:
                    logger.warning(
                        "Failed to remove DuckDB table after upload failure",
                        exc_info=True,
                    )
            if final_path is not None:
                try:
                    final_path.unlink(missing_ok=True)
                except OSError:
                    logger.warning(
                        "Failed to remove dataset file after upload failure",
                        exc_info=True,
                    )
            raise
        finally:
            try:
                temp_path.unlink(missing_ok=True)
            except OSError:
                logger.warning("Failed to remove temporary upload file", exc_info=True)

    def delete_dataset(self, dataset_id: uuid.UUID) -> None:
        """Delete dataset metadata, materialized DuckDB table, and stored file."""
        dataset_id_str = str(dataset_id)
        dataset = self._repository.get_by_id(dataset_id_str)
        if dataset is None:
            raise DatasetNotFoundError(dataset_id_str)

        upload_root = self._upload_dir.resolve()
        try:
            resolved_path = Path(dataset.file_path).resolve()
            resolved_path.relative_to(upload_root)
        except (OSError, ValueError) as exc:
            raise AppError(
                code="DATASET_STORAGE_ERROR",
                message="Dataset storage path is invalid.",
                status_code=500,
            ) from exc

        try:
            drop_dataset_table(self._settings.duckdb_dir, dataset.id)
            if resolved_path.is_file():
                resolved_path.unlink()
            self._repository.delete(dataset)
            self._db_session.commit()
            logger.info(
                "Dataset deleted",
                extra={"extra_fields": {"dataset_id": dataset_id_str}},
            )
        except Exception:
            self._db_session.rollback()
            raise

    @staticmethod
    def _sanitize_filename(filename: Optional[str]) -> str:
        """Validate and sanitize the original filename for display metadata only."""
        if filename is None:
            raise UnsupportedFileTypeError()
        cleaned = filename.replace("\\", "/").split("/")[-1].strip()
        cleaned = "".join(char for char in cleaned if ord(char) >= 32)
        if len(cleaned) > 255:
            cleaned = cleaned[-255:]
        if not cleaned or not cleaned.lower().endswith(".csv"):
            raise UnsupportedFileTypeError()
        return cleaned
