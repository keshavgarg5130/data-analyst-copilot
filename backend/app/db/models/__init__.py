"""SQLAlchemy 2.0 ORM declarative base and models package."""

from app.db.models.base import Base, TimestampMixin

__all__ = ["Base", "TimestampMixin"]
