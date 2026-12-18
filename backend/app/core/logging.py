import json
import logging
import sys
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

_REDACTED_FIELDS = ("api_key", "gemini_api_key", "authorization", "password", "token", "secret")
_SAFE_NUMERIC_TOKEN_FIELDS = {"prompt_tokens", "completion_tokens", "total_tokens"}


def _redact_value(key: str, value: Any) -> Any:
    lowered = key.lower()
    if lowered in _SAFE_NUMERIC_TOKEN_FIELDS and isinstance(value, int):
        return value
    if any(sensitive in lowered for sensitive in _REDACTED_FIELDS):
        return "[REDACTED]"
    return value


class JsonFormatter(logging.Formatter):
    """Structured JSON log formatter attaching UTC timestamp and request_id."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": request_id_ctx.get("-"),
        }

        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            for key, value in extra_fields.items():
                payload[key] = _redact_value(str(key), value)

        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload, default=str)


def configure_logging(log_level: str = "INFO") -> None:
    """Configure root and uvicorn loggers to emit structured JSON logs."""
    level = getattr(logging, log_level.upper(), logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(level)

    for logger_name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        uv_logger = logging.getLogger(logger_name)
        uv_logger.handlers.clear()
        uv_logger.addHandler(handler)
        uv_logger.setLevel(level)
        uv_logger.propagate = False
