from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.exceptions import AppError
from app.main import create_app


def test_unknown_route_returns_standard_error_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist", headers={"X-Request-ID": "req_custom_123"})

    assert response.status_code == 404
    assert response.headers["X-Request-ID"] == "req_custom_123"
    body = response.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["request_id"] == "req_custom_123"


def test_app_error_and_unhandled_exception_use_envelope(test_settings: Settings) -> None:
    app: FastAPI = create_app(settings=test_settings)

    @app.get("/_test/domain-error")
    def raise_domain_error() -> None:
        raise AppError(code="TEST_ERROR", message="Domain failure", status_code=409)

    @app.get("/_test/unhandled")
    def raise_unhandled() -> None:
        raise RuntimeError("sensitive internal trace detail")

    with TestClient(app, raise_server_exceptions=False) as test_client:
        domain_resp = test_client.get("/_test/domain-error")
        assert domain_resp.status_code == 409
        assert domain_resp.json()["error"] == {
            "code": "TEST_ERROR",
            "message": "Domain failure",
            "details": None,
        }

        crash_resp = test_client.get("/_test/unhandled")
        assert crash_resp.status_code == 500
        crash_body = crash_resp.json()
        assert crash_body["error"]["code"] == "INTERNAL_SERVER_ERROR"
        assert "sensitive internal trace detail" not in crash_body["error"]["message"]
