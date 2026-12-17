from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.database import session_generator
from app.services.health_service import HealthService


def get_app_settings(request: Request) -> Settings:
    """Resolve Settings attached to FastAPI application state."""
    settings: Settings = request.app.state.settings
    return settings


def get_db(request: Request) -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session from application state."""
    session_factory = request.app.state.session_factory
    yield from session_generator(session_factory)


def get_health_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
) -> HealthService:
    """Construct HealthService dependency."""
    return HealthService(settings=settings, db_session=db_session)
