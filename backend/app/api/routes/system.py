from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import get_app_settings, get_provider_factory
from app.core.config import Settings
from app.core.exceptions import ProviderNotConfiguredError
from app.schemas.system import SystemInfoResponse
from app.services.session_service import ProviderFactory

router = APIRouter(prefix="/system", tags=["system"])


@router.get("", response_model=SystemInfoResponse)
def get_system_info(
    settings: Annotated[Settings, Depends(get_app_settings)],
    provider_factory: Annotated[ProviderFactory, Depends(get_provider_factory)],
) -> SystemInfoResponse:
    """Expose non-secret configuration (never the API key)."""
    try:
        provider_factory(settings)
        ai_enabled = True
    except ProviderNotConfiguredError:
        ai_enabled = False
    return SystemInfoResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        llm_provider=settings.llm_provider,
        llm_model=settings.gemini_model,
        ai_enabled=ai_enabled,
        max_upload_mb=settings.max_upload_mb,
        max_query_rows=settings.max_query_rows,
    )
