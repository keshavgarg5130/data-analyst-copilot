from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.ai.providers.factory import create_llm_provider
from app.core.config import Settings
from app.db.database import session_generator
from app.services.chart_service import ChartService
from app.services.dataset_service import DatasetService
from app.services.health_service import HealthService
from app.services.session_service import ProviderFactory, SessionService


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
    return DatasetService(settings=settings, db=db_session)


def get_chart_service(
    dataset_service: Annotated[DatasetService, Depends(get_dataset_service)],
) -> ChartService:
    return ChartService(dataset_service)


def get_provider_factory() -> ProviderFactory:
    """LLM provider factory; overridden with fakes in tests."""
    return create_llm_provider


def get_session_service(
    settings: Annotated[Settings, Depends(get_app_settings)],
    db_session: Annotated[Session, Depends(get_db)],
    provider_factory: Annotated[ProviderFactory, Depends(get_provider_factory)],
) -> SessionService:
    return SessionService(settings=settings, db=db_session, provider_factory=provider_factory)
