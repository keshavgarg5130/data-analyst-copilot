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
    """Raised when an AI provider is requested without required configuration."""

    def __init__(self, provider_name: str, message: Optional[str] = None) -> None:
        super().__init__(
            code="AI_PROVIDER_NOT_CONFIGURED",
            message=message
            or f"LLM provider '{provider_name}' is not configured or not yet enabled.",
            status_code=501,
            details={"provider": provider_name},
        )


class DatasetNotFoundError(AppError):
    """Raised when a dataset identifier does not match a registered dataset."""

    def __init__(self, dataset_id: str) -> None:
        super().__init__(
            code="DATASET_NOT_FOUND",
            message="Dataset was not found.",
            status_code=404,
            details={"dataset_id": dataset_id},
        )


class UnsupportedFileTypeError(AppError):
    """Raised when an upload is not an accepted dataset file format."""

    def __init__(self, message: str = "Only CSV files are supported.") -> None:
        super().__init__(
            code="UNSUPPORTED_MEDIA_TYPE",
            message=message,
            status_code=415,
        )


class PayloadTooLargeError(AppError):
    """Raised when an uploaded file exceeds the configured maximum size."""

    def __init__(self, max_upload_mb: int) -> None:
        super().__init__(
            code="PAYLOAD_TOO_LARGE",
            message=f"Uploaded file exceeds the maximum size of {max_upload_mb} MB.",
            status_code=413,
            details={"max_upload_mb": max_upload_mb},
        )


class InvalidDatasetFileError(AppError):
    """Raised when an uploaded file cannot be parsed as a valid tabular CSV dataset."""

    def __init__(self, message: str) -> None:
        super().__init__(
            code="INVALID_DATASET_FILE",
            message=message,
            status_code=422,
        )


class SessionNotFoundError(AppError):
    """Raised when an analysis session identifier does not exist."""

    def __init__(self, session_id: str) -> None:
        super().__init__(
            code="SESSION_NOT_FOUND",
            message="Analysis session was not found.",
            status_code=404,
            details={"session_id": session_id},
        )


class DatasetAccessError(AppError):
    """Raised when a tool or request requests an unauthorized dataset."""

    def __init__(self, dataset_id: str) -> None:
        super().__init__(
            code="DATASET_NOT_AUTHORIZED",
            message="The requested dataset is not available in the current session context.",
            status_code=403,
            details={"dataset_id": dataset_id},
        )


class InvalidAnalyticsRequestError(AppError):
    """Raised when an analytical request references invalid operations or columns."""

    def __init__(
        self,
        message: str,
        code: str = "INVALID_ANALYTICS_REQUEST",
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=422,
            details=details,
        )


class UnsafeQueryError(AppError):
    """Raised when SQL fails read-only or dataset-scope validation."""

    def __init__(
        self, message: str = "The SQL query was rejected by the safety validator."
    ) -> None:
        super().__init__(
            code="UNSAFE_QUERY",
            message=message,
            status_code=422,
        )


class QueryExecutionError(AppError):
    """Raised when a validated analytical query fails during DuckDB execution."""

    def __init__(self, message: str = "The analytical query could not be executed.") -> None:
        super().__init__(
            code="QUERY_EXECUTION_ERROR",
            message=message,
            status_code=400,
        )


class QueryTimeoutError(AppError):
    """Raised when a DuckDB query exceeds the configured execution timeout."""

    def __init__(self) -> None:
        super().__init__(
            code="QUERY_TIMEOUT",
            message="The analytical query exceeded the execution time limit.",
            status_code=504,
        )


class AIProviderError(AppError):
    """Raised when the external LLM provider fails or returns an unusable response."""

    def __init__(
        self,
        message: str = "The AI provider is currently unavailable.",
        details: Optional[dict[str, Any]] = None,
    ) -> None:
        super().__init__(
            code="AI_PROVIDER_ERROR",
            message=message,
            status_code=502,
            details=details,
        )


class AIRateLimitedError(AppError):
    """Raised when the LLM provider rate-limits requests after retries."""

    def __init__(self) -> None:
        super().__init__(
            code="AI_RATE_LIMITED",
            message="The AI provider rate-limited the request. Please try again shortly.",
            status_code=429,
        )


class AIInvalidOutputError(AppError):
    """Raised when the LLM response cannot be interpreted safely."""

    def __init__(self, message: str = "The AI provider returned an invalid response.") -> None:
        super().__init__(
            code="AI_INVALID_OUTPUT",
            message=message,
            status_code=502,
        )


class AIStepLimitError(AppError):
    """Raised when the agent exceeds its bounded tool-calling budget."""

    def __init__(self) -> None:
        super().__init__(
            code="AI_STEP_LIMIT_EXCEEDED",
            message="The analysis exceeded the maximum number of orchestration steps.",
            status_code=502,
        )
