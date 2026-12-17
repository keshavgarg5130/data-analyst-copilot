from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import get_health_service
from app.schemas.health import HealthResponse, ReadinessResponse
from app.services.health_service import HealthService

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Application health check")
def get_health(
    health_service: Annotated[HealthService, Depends(get_health_service)],
) -> HealthResponse:
    """Return service health status, version, environment, and database check."""
    return health_service.get_health()


@router.get("/ready", response_model=ReadinessResponse, summary="Application readiness check")
def get_readiness(
    health_service: Annotated[HealthService, Depends(get_health_service)],
) -> ReadinessResponse:
    """Verify runtime dependencies are initialized and ready."""
    return health_service.get_readiness()
