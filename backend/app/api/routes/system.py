from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import get_app_settings
from app.core.config import Settings
from app.schemas.system import SystemInfoResponse

router = APIRouter(prefix="/system", tags=["system"])


@router.get("", response_model=SystemInfoResponse)
def get_system_info(settings: Annotated[Settings, Depends(get_app_settings)]) -> SystemInfoResponse:
    """Expose non-secret configuration for the Settings page (never the API key)."""
    provider = settings.llm_provider.strip().lower()
    # Mirrors create_llm_provider: Gemini is usable once a non-blank key is configured.
    ai_enabled = provider == "gemini" and bool((settings.gemini_api_key or "").strip())
    return SystemInfoResponse(
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        llm_provider=settings.llm_provider,
        llm_model=settings.gemini_model,
        ai_enabled=ai_enabled,
        max_upload_mb=settings.max_upload_mb,
        max_query_rows=settings.max_query_rows,
        max_dataset_rows=settings.max_dataset_rows,
        max_dataset_columns=settings.max_dataset_columns,
    )
