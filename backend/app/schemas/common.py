from typing import Any, Optional

from pydantic import BaseModel


class ErrorDetail(BaseModel):
    """Structured error body returned in all 4xx/5xx responses."""

    code: str
    message: str
    details: Optional[dict[str, Any]] = None


class ErrorEnvelope(BaseModel):
    """Canonical API error envelope."""

    error: ErrorDetail
    request_id: str
