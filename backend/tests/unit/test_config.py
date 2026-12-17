import json
import logging
from pathlib import Path

import pytest

from app.ai.providers.factory import create_llm_provider
from app.core.config import Settings
from app.core.exceptions import ProviderNotConfiguredError
from app.core.logging import JsonFormatter


def test_settings_parse_cors_origins_trims_whitespace() -> None:
    settings = Settings(
        cors_origins=" http://localhost:5173 , http://127.0.0.1:5173 ",
        database_url="sqlite:///:memory:",
    )
    assert settings.cors_origins_list == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]


def test_settings_ensure_storage_directories_creates_paths(tmp_path: Path) -> None:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path / 'nested' / 'metadata.db'}",
        duckdb_dir=str(tmp_path / "duckdb"),
        upload_dir=str(tmp_path / "uploads"),
    )
    settings.ensure_storage_directories()

    assert (tmp_path / "nested").is_dir()
    assert (tmp_path / "duckdb").is_dir()
    assert (tmp_path / "uploads").is_dir()


def test_json_formatter_redacts_sensitive_extra_fields() -> None:
    formatter = JsonFormatter()
    record = logging.LogRecord(
        name="app.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="Testing redaction",
        args=(),
        exc_info=None,
    )
    record.extra_fields = {
        "gemini_api_key": "super-secret-key",
        "environment": "test",
        "prompt_tokens": 12,
        "completion_tokens": 5,
        "total_tokens": 17,
        "access_token": "secret-token",
    }

    parsed = json.loads(formatter.format(record))
    assert parsed["gemini_api_key"] == "[REDACTED]"
    assert parsed["access_token"] == "[REDACTED]"
    assert parsed["environment"] == "test"
    assert parsed["prompt_tokens"] == 12
    assert parsed["completion_tokens"] == 5
    assert parsed["total_tokens"] == 17
    assert parsed["message"] == "Testing redaction"


def test_create_llm_provider_requires_gemini_api_key(test_settings: Settings) -> None:
    with pytest.raises(ProviderNotConfiguredError) as exc_info:
        create_llm_provider(test_settings)

    assert exc_info.value.code == "AI_PROVIDER_NOT_CONFIGURED"
    assert exc_info.value.status_code == 501


def test_create_llm_provider_rejects_unsupported_provider(
    test_settings: Settings,
) -> None:
    settings = test_settings.model_copy(
        update={"llm_provider": "unsupported", "gemini_api_key": "test-key"}
    )
    with pytest.raises(ProviderNotConfiguredError) as exc_info:
        create_llm_provider(settings)

    assert exc_info.value.code == "AI_PROVIDER_NOT_CONFIGURED"
