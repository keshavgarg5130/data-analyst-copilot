from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables and optional .env file."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Data Analyst Copilot API"
    app_version: str = "0.1.0"
    app_env: str = Field(default="development")
    app_host: str = Field(default="0.0.0.0")
    app_port: int = Field(default=8000, ge=1, le=65535)
    log_level: str = Field(default="INFO")
    cors_origins: str = Field(default="http://localhost:5173")

    database_url: str = Field(default="sqlite:///./data/metadata.db")
    duckdb_dir: str = Field(default="./data/duckdb")
    upload_dir: str = Field(default="./data/uploads")
    max_upload_mb: int = Field(default=50, ge=1, le=1024)
    max_dataset_rows: int = Field(default=200000, ge=1, le=5000000)
    max_dataset_columns: int = Field(default=200, ge=1, le=2000)
    query_timeout_seconds: int = Field(default=15, ge=1, le=300)
    max_query_rows: int = Field(default=1000, ge=1, le=10000)

    max_agent_steps: int = Field(default=5, ge=1, le=20)
    max_tool_calls: int = Field(default=12, ge=1, le=50)
    max_tool_output_chars: int = Field(default=12000, ge=1000, le=100000)
    max_context_messages: int = Field(default=10, ge=1, le=100)
    max_preview_rows: int = Field(default=20, ge=1, le=100)

    gemini_api_key: Optional[str] = Field(default=None)
    gemini_model: str = Field(default="gemini-2.5-flash")
    llm_provider: str = Field(default="gemini")
    llm_timeout_seconds: int = Field(default=30, ge=1, le=300)
    llm_max_retries: int = Field(default=2, ge=0, le=5)
    llm_retry_backoff_seconds: float = Field(default=0.5, ge=0.0, le=10.0)

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.strip().upper()

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_bytes(self) -> int:
        """Return the maximum accepted upload size in bytes."""
        return self.max_upload_mb * 1024 * 1024

    def ensure_storage_directories(self) -> None:
        """Create local storage directories required by SQLite, DuckDB, and uploads."""
        Path(self.duckdb_dir).mkdir(parents=True, exist_ok=True)
        Path(self.upload_dir).mkdir(parents=True, exist_ok=True)
        is_file_sqlite = self.database_url.startswith(
            "sqlite:///"
        ) and not self.database_url.endswith(":memory:")
        if is_file_sqlite:
            db_file = self.database_url.replace("sqlite:///", "", 1)
            Path(db_file).parent.mkdir(parents=True, exist_ok=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached runtime settings instance."""
    return Settings()
