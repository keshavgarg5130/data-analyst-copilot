from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture(autouse=True)
def _ignore_local_env_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep tests independent of a developer's local .env (limits, keys, paths)."""
    monkeypatch.setitem(Settings.model_config, "env_file", None)


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    """Provide isolated Settings pointing SQLite, DuckDB, and uploads into tmp_path."""
    return Settings(
        app_env="test",
        app_version="0.1.0",
        database_url=f"sqlite:///{tmp_path / 'metadata.db'}",
        duckdb_dir=str(tmp_path / "duckdb"),
        upload_dir=str(tmp_path / "uploads"),
        cors_origins="http://localhost:5173",
        log_level="INFO",
    )


@pytest.fixture()
def client(test_settings: Settings) -> Iterator[TestClient]:
    """Yield a FastAPI TestClient running full lifespan startup and shutdown."""
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client

