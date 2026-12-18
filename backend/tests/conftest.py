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


def make_sales_csv(rows: int = 24) -> bytes:
    """Deterministic sales fixture with date, category, channel, revenue and spend columns."""
    lines = ["order_id,order_date,category,channel,revenue,marketing_spend"]
    categories = ["Books", "Games", "Toys"]
    channels = ["Online", "Retail"]
    for i in range(rows):
        month = (i % 6) + 1
        revenue = 100 + i * 10
        spend = 20 + i
        lines.append(
            f"{i + 1},2026-{month:02d}-15,{categories[i % 3]},{channels[i % 2]},{revenue},{spend}"
        )
    return ("\n".join(lines) + "\n").encode()


@pytest.fixture()
def upload_csv(client: TestClient):  # type: ignore[no-untyped-def]
    """Upload helper returning the created dataset JSON."""

    def _upload(name: str = "sales.csv", content: bytes = b"") -> dict:  # type: ignore[type-arg]
        payload = content or make_sales_csv()
        response = client.post(
            "/api/v1/datasets", files={"file": (name, payload, "text/csv")}
        )
        assert response.status_code == 201, response.text
        return response.json()  # type: ignore[no-any-return]

    return _upload
