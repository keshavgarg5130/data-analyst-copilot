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


class DatasetNotFoundError(AppError):
    """Raised when a referenced dataset does not exist."""

    def __init__(self, dataset_id: str) -> None:
        super().__init__(
            code="DATASET_NOT_FOUND",
            message="Dataset was not found.",
            status_code=404,
            details={"dataset_id": dataset_id},
        )


class SessionNotFoundError(AppError):
    """Raised when a referenced analysis session does not exist."""

    def __init__(self, session_id: str) -> None:
        super().__init__(
            code="SESSION_NOT_FOUND",
            message="Analysis session was not found.",
            status_code=404,
            details={"session_id": session_id},
        )


class UnsupportedMediaTypeError(AppError):
    """Raised when an uploaded file is not an accepted dataset format."""

    def __init__(self, message: str = "Only .csv files are supported.") -> None:
        super().__init__(code="UNSUPPORTED_MEDIA_TYPE", message=message, status_code=415)


class PayloadTooLargeError(AppError):
    """Raised when an uploaded file exceeds MAX_UPLOAD_MB."""

    def __init__(self, max_upload_mb: int) -> None:
        super().__init__(
            code="PAYLOAD_TOO_LARGE",
            message=f"File exceeds the {max_upload_mb} MB upload limit.",
            status_code=413,
            details={"max_upload_mb": max_upload_mb},
        )


class InvalidDatasetFileError(AppError):
    """Raised when an uploaded file cannot be parsed into a non-empty table."""

    def __init__(self, message: str) -> None:
        super().__init__(code="INVALID_DATASET_FILE", message=message, status_code=422)


class DatasetNotInSessionError(AppError):
    """Raised when a request references datasets that are not attached to the session."""

    def __init__(self, dataset_ids: list[str]) -> None:
        super().__init__(
            code="DATASET_NOT_IN_SESSION",
            message="One or more datasets are not part of this analysis session.",
            status_code=403,
            details={"dataset_ids": dataset_ids},
        )


class NoDatasetsSelectedError(AppError):
    """Raised when an analysis request has no dataset context."""

    def __init__(self) -> None:
        super().__init__(
            code="NO_DATASETS_SELECTED",
            message="Select at least one dataset before asking a question.",
            status_code=422,
        )


class InvalidChartRequestError(AppError):
    """Raised when a chart request references unknown or incompatible columns."""

    def __init__(self, message: str, details: Optional[dict[str, Any]] = None) -> None:
        super().__init__(
            code="INVALID_CHART_REQUEST", message=message, status_code=422, details=details
        )


class AnalyticsExecutionError(AppError):
    """Raised when a DuckDB analytical computation fails."""

    def __init__(self, message: str = "Analytical computation failed.") -> None:
        super().__init__(code="QUERY_EXECUTION_ERROR", message=message, status_code=400)


class AIRateLimitedError(AppError):
    """Raised when the LLM provider keeps rate-limiting after bounded retries."""

    def __init__(self) -> None:
        super().__init__(
            code="AI_RATE_LIMITED",
            message="The AI provider is rate limiting requests. Please retry shortly.",
            status_code=429,
        )


class AIProviderError(AppError):
    """Raised when the LLM provider fails, times out, or rejects the request."""

    def __init__(self, message: str = "The AI provider request failed.") -> None:
        super().__init__(code="AI_PROVIDER_ERROR", message=message, status_code=502)


class AIInvalidOutputError(AppError):
    """Raised when the model output cannot be used (e.g., empty or malformed)."""

    def __init__(self, message: str = "The AI provider returned an unusable response.") -> None:
        super().__init__(code="AI_INVALID_OUTPUT", message=message, status_code=502)


class AIStepLimitExceededError(AppError):
    """Raised when the agent exhausts its tool-calling budget without answering."""

    def __init__(self, steps: int) -> None:
        super().__init__(
            code="AI_STEP_LIMIT_EXCEEDED",
            message="The analysis needed more steps than allowed. Try a more specific question.",
            status_code=502,
            details={"max_agent_steps": steps},
        )
