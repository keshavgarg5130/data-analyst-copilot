from typing import Optional

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.db.models import AnalysisSession, SessionDataset


class SessionRepository:
    """SQLAlchemy persistence for analysis sessions and their selected datasets."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def add(self, session: AnalysisSession) -> AnalysisSession:
        self._db.add(session)
        return session

    def get(self, session_id: str) -> Optional[AnalysisSession]:
        return self._db.get(AnalysisSession, session_id)

    def list_page(self, limit: int, offset: int) -> list[AnalysisSession]:
        stmt = (
            select(AnalysisSession)
            .order_by(AnalysisSession.updated_at.desc(), AnalysisSession.id)
            .limit(limit)
            .offset(offset)
        )
        return list(self._db.scalars(stmt).all())

    def count(self) -> int:
        return int(self._db.scalar(select(func.count()).select_from(AnalysisSession)) or 0)

    def dataset_ids(self, session_id: str) -> list[str]:
        stmt = (
            select(SessionDataset.dataset_id)
            .where(SessionDataset.session_id == session_id)
            .order_by(SessionDataset.position)
        )
        return list(self._db.scalars(stmt).all())

    def replace_datasets(self, session_id: str, dataset_ids: list[str]) -> None:
        self._db.execute(delete(SessionDataset).where(SessionDataset.session_id == session_id))
        for position, dataset_id in enumerate(dataset_ids):
            self._db.add(
                SessionDataset(session_id=session_id, dataset_id=dataset_id, position=position)
            )
