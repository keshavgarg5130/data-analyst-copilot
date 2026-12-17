
from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Response schema for /api/v1/health."""

    status: str
    service: str
    version: str
    environment: str
    database: str


class ReadinessResponse(BaseModel):
    """Response schema for /ready."""

    status: str
    checks: dict[str, str]
