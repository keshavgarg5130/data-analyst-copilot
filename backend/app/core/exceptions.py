from typing import Any, Optional


class AppError(Exception):
    """Base domain exception mapped to the standard JSON error envelope."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details


class ServiceUnavailableError(AppError):
    """Raised when a required backend dependency (e.g., SQLite or storage) is unavailable."""

    def __init__(
        self,
        message: str = "Service dependency is unavailable.",
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(
            code="SERVICE_UNREADY",
            message=message,
            status_code=503,
            details=details,
        )


class ProviderNotConfiguredError(AppError):
    """Raised when an AI provider is requested before integration/configuration is available."""

    def __init__(self, provider_name: str) -> None:
        super().__init__(
            code="AI_PROVIDER_NOT_CONFIGURED",
            message=f"LLM provider '{provider_name}' is not configured or not yet enabled.",
            status_code=501,
            details={"provider": provider_name},
        )
