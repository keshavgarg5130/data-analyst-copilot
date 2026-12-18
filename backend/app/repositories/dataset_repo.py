from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import Dataset


class DatasetRepository:
    """SQLAlchemy persistence for dataset metadata (no commits; service owns transactions)."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def add(self, dataset: Dataset) -> Dataset:
        self._db.add(dataset)
        return dataset

    def get(self, dataset_id: str) -> Optional[Dataset]:
        return self._db.get(Dataset, dataset_id)

    def get_many(self, dataset_ids: list[str]) -> list[Dataset]:
        if not dataset_ids:
            return []
        rows = self._db.scalars(select(Dataset).where(Dataset.id.in_(dataset_ids))).all()
        by_id = {row.id: row for row in rows}
        return [by_id[i] for i in dataset_ids if i in by_id]

    def list_page(self, limit: int, offset: int) -> list[Dataset]:
        stmt = (
            select(Dataset)
            .order_by(Dataset.created_at.desc(), Dataset.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self._db.scalars(stmt).all())

    def count(self) -> int:
        return int(self._db.scalar(select(func.count()).select_from(Dataset)) or 0)

    def delete(self, dataset: Dataset) -> None:
        self._db.delete(dataset)
