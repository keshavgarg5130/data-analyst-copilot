from collections.abc import Iterator
from typing import Any, Optional

import pytest
from fastapi.testclient import TestClient

from app.ai.providers.base import LLMMessage, LLMResponse, LLMToolCall, LLMToolSpec
from app.api.deps import get_provider_factory
from app.core.config import Settings
from app.main import create_app


class ScriptedProvider:
    """Deterministic fake model: replays scripted responses and records every request."""

    def __init__(self) -> None:
        self.script: list[LLMResponse] = []
        self.requests: list[list[LLMMessage]] = []
        self.tools_offered: list[Optional[list[LLMToolSpec]]] = []

    def call(self, name: str, **args: Any) -> "ScriptedProvider":
        self.script.append(LLMResponse(model="fake", tool_calls=[LLMToolCall(name=name,
                                                                              arguments=args)]))
        return self

    def answer(self, text: str) -> "ScriptedProvider":
        self.script.append(LLMResponse(model="fake", content=text))
        return self

    def generate(self, messages: list[LLMMessage], tools: Optional[list[LLMToolSpec]] = None,
                 timeout_seconds: int = 30) -> LLMResponse:
        self.requests.append(list(messages))
        self.tools_offered.append(tools)
        return self.script.pop(0)

    def tool_results(self, request_index: int) -> list[str]:
        return [m.content for m in self.requests[request_index] if m.role == "tool"]


@pytest.fixture()
def model() -> ScriptedProvider:
    return ScriptedProvider()


@pytest.fixture()
def ai(test_settings: Settings, model: ScriptedProvider) -> Iterator[TestClient]:
    app = create_app(settings=test_settings)
    app.dependency_overrides[get_provider_factory] = lambda: (lambda _s: model)
    with TestClient(app) as c:
        yield c


def _setup(c: TestClient) -> tuple[str, str, str]:
    orders = b"order_id,channel,revenue\n1,Search,100\n2,Social,50\n3,Search,25\n"
    spend = b"channel,spend\nSearch,40\nSocial,25\n"
    a = c.post("/api/v1/datasets", files={"file": ("orders.csv", orders, "text/csv")}).json()["id"]
    b = c.post("/api/v1/datasets", files={"file": ("spend.csv", spend, "text/csv")}).json()["id"]
    sid = c.post("/api/v1/sessions", json={"dataset_ids": [a, b]}).json()["id"]
    return a, b, sid


def t(dataset_id: str) -> str:
    return "ds_" + dataset_id.replace("-", "")


def test_agent_joins_two_selected_datasets_and_returns_grounded_result(
    ai: TestClient, model: ScriptedProvider
) -> None:
    a, b, sid = _setup(ai)
    sql = (f"SELECT o.channel, SUM(o.revenue) / MAX(s.spend) AS roas FROM {t(a)} o "
           f"JOIN {t(b)} s USING (channel) GROUP BY 1 ORDER BY 1")
    model.call("run_readonly_sql", sql=sql).call(
        "create_chart", dataset_id=a, chart_type="bar", x_field="channel", y_field="revenue"
    ).answer("Search has ROAS 3.13 and Social 2.0.")

    r = ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "ROAS by channel?"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["answer"] == "Search has ROAS 3.13 and Social 2.0."
    assert body["sql"] == sql and body["steps"] == 3
    assert body["rows"] == [["Search", 3.125], ["Social", 2.0]]
    assert [c["name"] for c in body["columns"]] == ["channel", "roas"]
    assert body["chart"]["chart_type"] == "bar"
    assert {p["x"]: p["y"] for p in body["chart"]["data"]} == {"Search": 125, "Social": 50}
    assert body["chart_spec"]["dataset_id"] == a
    # The model saw both tables in its context and a bounded preview of the result.
    assert t(a) in model.requests[0][1].content and t(b) in model.requests[0][1].content
    assert '"Search", 3.125' in model.tool_results(1)[0]


def test_agent_unsafe_or_failing_sql_is_reported_to_model_which_can_recover(
    ai: TestClient, model: ScriptedProvider
) -> None:
    a, _b, sid = _setup(ai)
    model.call("run_readonly_sql", sql=f"DROP TABLE {t(a)}").call(
        "run_readonly_sql", sql=f"SELECT nope FROM {t(a)}"
    ).call("run_readonly_sql", sql=f"SELECT COUNT(*) AS n FROM {t(a)}").answer("3 orders.")
    body = ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "count"}).json()
    assert "Query rejected" in model.tool_results(1)[0]
    assert "Query failed" in model.tool_results(2)[-1]
    assert body["rows"] == [[3]]


def test_agent_cannot_reach_datasets_outside_session(
    ai: TestClient, model: ScriptedProvider
) -> None:
    a, _b, sid = _setup(ai)
    other = ai.post("/api/v1/datasets",
                    files={"file": ("secret.csv", b"x\n1\n", "text/csv")}).json()["id"]
    model.call("run_readonly_sql", sql=f"SELECT * FROM {t(other)}").call(
        "sample_rows", dataset_id=other
    ).answer("I cannot access that.")
    ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "q"})
    results = model.tool_results(2)
    assert "not available" in results[0]
    assert "not selected in this session" in results[1]
    assert t(other) not in model.requests[0][1].content


def test_agent_step_limit_returns_502_and_last_step_offers_no_tools(
    ai: TestClient, model: ScriptedProvider, test_settings: Settings
) -> None:
    _a, _b, sid = _setup(ai)
    for _ in range(test_settings.max_agent_steps):
        model.call("get_dataset_schema", dataset_id="x")
    r = ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "loop"})
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "AI_STEP_LIMIT_EXCEEDED"
    assert model.tools_offered[-1] is None and model.tools_offered[0]


def test_agent_tools_profile_and_sample(ai: TestClient, model: ScriptedProvider) -> None:
    a, _b, sid = _setup(ai)
    model.call("profile_column", dataset_id=a, column_name="revenue").call(
        "profile_column", dataset_id=a, column_name="channel"
    ).call("sample_rows", dataset_id=a, columns=["channel"], limit=2).call(
        "get_dataset_schema", dataset_id=a
    ).answer("done")
    ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "profile"})
    numeric, top, sample, schema = model.tool_results(4)
    assert '"max": 100' in numeric and '"median": 50' in numeric
    assert '"value": "Search", "count": 2' in top
    assert '"untrusted_tool_data": [["Search"], ["Social"]]' in sample
    assert '"row_count": 3' in schema


def test_conversation_is_persisted_and_used_for_follow_ups(
    ai: TestClient, model: ScriptedProvider
) -> None:
    a, _b, sid = _setup(ai)
    model.call("run_readonly_sql", sql=f"SELECT SUM(revenue) AS total FROM {t(a)}").answer(
        "Total revenue is 175."
    )
    ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "Total revenue?"})
    model.answer("Half of that is 87.5.")
    ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "And half of it?"})

    follow_up = model.requests[-1]
    texts = [m.content for m in follow_up]
    assert "Total revenue?" in texts
    assert any("Total revenue is 175." in x and "[SQL used: SELECT SUM(revenue)" in x
               for x in texts)

    items = ai.get(f"/api/v1/sessions/{sid}/messages").json()["items"]
    assert [m["role"] for m in items] == ["user", "assistant", "user", "assistant"]
    assert items[1]["rows"] == [[175]] and items[1]["sql"].startswith("SELECT SUM")
    assert items[3]["content"] == "Half of that is 87.5."


def test_empty_model_answer_is_invalid_output(ai: TestClient, model: ScriptedProvider) -> None:
    _a, _b, sid = _setup(ai)
    model.answer("   ")
    r = ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "q"})
    assert r.status_code == 502 and r.json()["error"]["code"] == "AI_INVALID_OUTPUT"
    assert ai.get(f"/api/v1/sessions/{sid}/messages").json()["items"] == []


def test_messages_for_unknown_session_404(client: TestClient) -> None:
    assert client.get("/api/v1/sessions/nope/messages").status_code == 404


def test_clear_messages(ai: TestClient, model: ScriptedProvider) -> None:
    _a, _b, sid = _setup(ai)
    model.answer("hi")
    ai.post(f"/api/v1/sessions/{sid}/queries", json={"question": "q"})
    assert ai.delete(f"/api/v1/sessions/{sid}/messages").status_code == 204
    assert ai.get(f"/api/v1/sessions/{sid}/messages").json()["items"] == []
    assert ai.get(f"/api/v1/sessions/{sid}").json()["dataset_ids"]  # selection kept
