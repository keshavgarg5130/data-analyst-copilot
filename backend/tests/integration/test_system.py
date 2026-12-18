from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_system_info_reports_ai_disabled_without_key(client: TestClient) -> None:
    body = client.get("/api/v1/system").json()
    assert body["ai_enabled"] is False
    assert body["llm_provider"] == "gemini"
    assert body["max_upload_mb"] >= 1 and body["max_dataset_rows"] >= 1
    assert "gemini_api_key" not in body and "api_key" not in str(body).lower()


def test_system_info_reports_ai_enabled_with_key(test_settings: Settings) -> None:
    settings = test_settings.model_copy(update={"gemini_api_key": "test-key"})
    with TestClient(create_app(settings=settings)) as c:
        body = c.get("/api/v1/system").json()
    assert body["ai_enabled"] is True
    assert "test-key" not in str(body)
