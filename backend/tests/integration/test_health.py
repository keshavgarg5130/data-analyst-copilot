import shutil
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_api_v1_health_returns_status_version_and_db_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.headers.get("X-Request-ID")
    assert response.json() == {
        "status": "ok",
        "service": "Data Analyst Copilot API",
        "version": "0.1.0",
        "environment": "test",
        "database": "ok",
    }


def test_root_health_and_ready_endpoints_succeed(client: TestClient) -> None:
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "ok"

    ready_resp = client.get("/ready")
    assert ready_resp.status_code == 200
    assert ready_resp.json() == {
        "status": "ready",
        "checks": {"sqlite": "ok", "storage": "ok"},
    }


def test_cors_allows_configured_frontend_origin(client: TestClient) -> None:
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_ready_returns_503_when_storage_directory_missing(
    test_settings: Settings,
    tmp_path: Path,
) -> None:
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        shutil.rmtree(tmp_path / "uploads")
        response = test_client.get("/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "SERVICE_UNREADY"
    assert body["error"]["details"]["checks"]["storage"] == "error"
