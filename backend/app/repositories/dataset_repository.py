from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models.dataset import Dataset


class DatasetRepository:
    """Persistence operations for dataset metadata records."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, dataset: Dataset) -> Dataset:
        """Stage a new dataset record in the current session."""
        self._session.add(dataset)
        return dataset

    def get_by_id(self, dataset_id: str) -> Optional[Dataset]:
        """Return a dataset record by identifier, or None when absent."""
        return self._session.get(Dataset, dataset_id)

    def list_datasets(self, limit: int, offset: int) -> list[Dataset]:
        """Return a bounded page of datasets ordered newest first."""
        statement = (
            select(Dataset)
            .order_by(Dataset.created_at.desc(), Dataset.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(self._session.scalars(statement).all())

    def count(self) -> int:
        """Return total registered dataset count."""
        total = self._session.scalar(select(func.count()).select_from(Dataset))
        return int(total or 0)

    def delete(self, dataset: Dataset) -> None:
        """Stage deletion of a dataset record in the current session."""
        self._session.delete(dataset)
