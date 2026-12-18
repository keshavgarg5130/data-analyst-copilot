from collections.abc import Iterator
from typing import Optional

import pytest
from fastapi.testclient import TestClient

from app.ai.providers.base import LLMMessage, LLMResponse, LLMToolSpec
from app.api.deps import get_provider_factory
from app.core.config import Settings
from app.main import create_app


class RecordingProvider:
    """Fake LLM provider that records the messages it receives."""

    def __init__(self) -> None:
        self.messages: list[LLMMessage] = []

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[LLMToolSpec]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        self.messages = messages
        return LLMResponse(content="fake answer", model="fake-model")


@pytest.fixture()
def fake_provider() -> RecordingProvider:
    return RecordingProvider()


@pytest.fixture()
def ai_client(test_settings: Settings, fake_provider: RecordingProvider) -> Iterator[TestClient]:
    app = create_app(settings=test_settings)
    app.dependency_overrides[get_provider_factory] = lambda: (lambda _s: fake_provider)
    with TestClient(app) as c:
        yield c


def _upload(c: TestClient, name: str, body: bytes) -> str:
    r = c.post("/api/v1/datasets", files={"file": (name, body, "text/csv")})
    assert r.status_code == 201
    return str(r.json()["id"])


def test_session_create_and_update_selection(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    a, b = upload_csv("a.csv")["id"], upload_csv("b.csv")["id"]
    created = client.post("/api/v1/sessions", json={"dataset_ids": [a, b, a]})
    assert created.status_code == 201
    body = created.json()
    assert body["dataset_ids"] == [a, b]
    assert body["active_dataset_id"] == a

    updated = client.put(
        f"/api/v1/sessions/{body['id']}/datasets",
        json={"dataset_ids": [b], "active_dataset_id": b},
    )
    assert updated.status_code == 200
    assert updated.json()["dataset_ids"] == [b]
    assert client.get(f"/api/v1/sessions/{body['id']}").json()["active_dataset_id"] == b


def test_session_rejects_unknown_dataset_and_active_outside_selection(
    client: TestClient, upload_csv  # type: ignore[no-untyped-def]
) -> None:
    a = upload_csv()["id"]
    unknown = client.post("/api/v1/sessions", json={"dataset_ids": [a, "missing-id"]})
    assert unknown.status_code == 404
    assert unknown.json()["error"]["code"] == "DATASET_NOT_FOUND"
    outside = client.post(
        "/api/v1/sessions", json={"dataset_ids": [a], "active_dataset_id": "other"}
    )
    assert outside.status_code == 403


def test_deleting_dataset_removes_it_from_session(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    a, b = upload_csv("a.csv")["id"], upload_csv("b.csv")["id"]
    sid = client.post("/api/v1/sessions", json={"dataset_ids": [a, b]}).json()["id"]
    client.delete(f"/api/v1/datasets/{a}")
    session = client.get(f"/api/v1/sessions/{sid}").json()
    assert session["dataset_ids"] == [b]
    assert session["active_dataset_id"] is None


def test_query_without_provider_returns_501(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    a = upload_csv()["id"]
    sid = client.post("/api/v1/sessions", json={"dataset_ids": [a]}).json()["id"]
    r = client.post(f"/api/v1/sessions/{sid}/queries", json={"question": "Total revenue?"})
    assert r.status_code == 501
    assert r.json()["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"


def test_query_passes_all_selected_datasets_to_provider(
    ai_client: TestClient, fake_provider: RecordingProvider
) -> None:
    a = _upload(ai_client, "orders.csv", b"order_id,revenue\n1,10\n")
    b = _upload(ai_client, "ads.csv", b"day,spend\n2026-01-01,5\n")
    sid = ai_client.post(
        "/api/v1/sessions", json={"dataset_ids": [a, b], "active_dataset_id": b}
    ).json()["id"]

    r = ai_client.post(f"/api/v1/sessions/{sid}/queries", json={"question": "Compare them"})
    assert r.status_code == 200
    body = r.json()
    assert body["dataset_ids"] == [a, b]
    assert body["active_dataset_id"] == b
    assert body["answer"] == "fake answer"
    context = fake_provider.messages[1].content
    assert a in context and b in context
    assert '"revenue"' in context and '"spend"' in context
    assert "<untrusted_dataset_metadata>" in context
    assert f'"table": "ds_{a.replace("-", "")}"' in context
    assert fake_provider.messages[-1].content == "Compare them"


def test_query_subset_and_unauthorized_dataset(
    ai_client: TestClient, fake_provider: RecordingProvider
) -> None:
    a = _upload(ai_client, "a.csv", b"x\n1\n")
    b = _upload(ai_client, "b.csv", b"y\n2\n")
    outsider = _upload(ai_client, "c.csv", b"z\n3\n")
    sid = ai_client.post("/api/v1/sessions", json={"dataset_ids": [a, b]}).json()["id"]

    subset = ai_client.post(
        f"/api/v1/sessions/{sid}/queries", json={"question": "q", "dataset_ids": [b]}
    )
    assert subset.status_code == 200
    assert subset.json()["dataset_ids"] == [b]
    assert a not in fake_provider.messages[1].content

    denied = ai_client.post(
        f"/api/v1/sessions/{sid}/queries", json={"question": "q", "dataset_ids": [outsider]}
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "DATASET_NOT_IN_SESSION"


def test_query_with_no_selected_datasets_returns_422(ai_client: TestClient) -> None:
    sid = ai_client.post("/api/v1/sessions", json={}).json()["id"]
    r = ai_client.post(f"/api/v1/sessions/{sid}/queries", json={"question": "hi"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "NO_DATASETS_SELECTED"


def test_unknown_session_returns_404(client: TestClient) -> None:
    r = client.post("/api/v1/sessions/nope/queries", json={"question": "hi"})
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "SESSION_NOT_FOUND"


def test_system_info_reports_ai_disabled_without_secret(client: TestClient) -> None:
    body = client.get("/api/v1/system").json()
    assert body["ai_enabled"] is False
    assert "gemini_api_key" not in body
    assert body["max_upload_mb"] == 50
