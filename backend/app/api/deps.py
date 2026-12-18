from collections.abc import Generator
from typing import Annotated, Optional

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.ai.providers.base import LLMProvider
from app.analytics.analytics_service import AnalyticsService
from app.core.config import Settings
from app.db.database import session_generator
from app.services.copilot_service import CopilotService
from app.services.dataset_service import DatasetService
from app.services.health_service import HealthService
from app.services.session_service import SessionService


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


def get_dataset_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
) -> DatasetService:
    """Construct DatasetService dependency."""
    return DatasetService(settings=settings, db_session=db_session)


def get_analytics_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
) -> AnalyticsService:
    """Construct AnalyticsService dependency."""
    return AnalyticsService(settings=settings, db_session=db_session)


def get_session_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
) -> SessionService:
    """Construct SessionService dependency."""
    return SessionService(settings=settings, db_session=db_session)


def get_copilot_service(
    request: Request,
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
) -> CopilotService:
    """Construct CopilotService dependency with optional app-state provider override."""
    provider: Optional[LLMProvider] = getattr(request.app.state, "llm_provider", None)
    return CopilotService(settings=settings, db_session=db_session, provider=provider)
