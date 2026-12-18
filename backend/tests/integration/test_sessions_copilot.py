from typing import Any, Optional

from fastapi.testclient import TestClient

from app.ai.providers.base import LLMResponse, LLMToolCall, LLMUsage
from app.ai.providers.fake import FakeLLMProvider
from app.analytics.duckdb_store import relation_name_for_dataset
from app.core.config import Settings
from app.core.exceptions import AIRateLimitedError
from app.main import create_app

CSV_ONE = (
    b"order_id,region,amount,order_date,status\n"
    b"1,West,10,2026-01-01,new\n"
    b"2,East,20,2026-01-15,done\n"
    b"3,West,30,2026-02-01,done\n"
    b"4,North,1000,2026-02-10,new\n"
    b"5,East,,2026-03-01,rare\n"
    b"6,East,20,2026-03-05,done\n"
    b"7,West,30,2026-03-10,new\n"
)

CSV_TWO = (
    b"order_id,region,amount,order_date,status\n"
    b"1,West,15,2026-01-02,new\n"
    b"2,East,5,2026-01-20,done\n"
    b"3,South,50,2026-02-03,done\n"
)


def _upload_dataset(client: TestClient, filename: str, content: bytes) -> str:
    response = client.post(
        "/api/v1/datasets",
        files={"file": (filename, content, "text/csv")},
    )
    assert response.status_code == 201
    return str(response.json()["id"])


def _create_session(
    client: TestClient,
    dataset_ids: list[str],
    title: str = "Sales review",
) -> dict[str, Any]:
    response = client.post(
        "/api/v1/sessions",
        json={"title": title, "dataset_ids": dataset_ids},
    )
    assert response.status_code == 201
    return response.json()


def _fake_provider(*responses: LLMResponse) -> FakeLLMProvider:
    return FakeLLMProvider(list(responses))


def _tool_call(name: str, arguments: dict[str, Any], call_id: str) -> LLMToolCall:
    return LLMToolCall(id=call_id, name=name, arguments=arguments)


def test_session_crud_and_dataset_context(client: TestClient) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "two.csv", CSV_TWO)

    create_response = client.post(
        "/api/v1/sessions",
        json={"title": "  Q1 review  ", "dataset_ids": [dataset_one, dataset_one]},
    )
    assert create_response.status_code == 201
    session = create_response.json()
    session_id = session["id"]
    assert session["title"] == "Q1 review"
    assert session["dataset_ids"] == [dataset_one]
    assert session["messages"] == []

    list_response = client.get("/api/v1/sessions")
    assert list_response.status_code == 200
    assert list_response.json()["total"] == 1
    assert list_response.json()["items"][0]["message_count"] == 0

    update_response = client.patch(
        f"/api/v1/sessions/{session_id}",
        json={"title": "Updated review", "dataset_ids": [dataset_one, dataset_two]},
    )
    assert update_response.status_code == 200
    assert update_response.json()["title"] == "Updated review"
    assert update_response.json()["dataset_ids"] == [dataset_one, dataset_two]

    get_response = client.get(f"/api/v1/sessions/{session_id}")
    assert get_response.status_code == 200
    assert get_response.json()["id"] == session_id

    delete_response = client.delete(f"/api/v1/sessions/{session_id}")
    assert delete_response.status_code == 204
    assert client.get(f"/api/v1/sessions/{session_id}").status_code == 404


def test_session_create_rejects_unknown_dataset(client: TestClient) -> None:
    response = client.post(
        "/api/v1/sessions",
        json={"dataset_ids": ["00000000-0000-0000-0000-000000000000"]},
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DATASET_NOT_FOUND"

    invalid_uuid = client.post("/api/v1/sessions", json={"dataset_ids": ["not-a-uuid"]})
    assert invalid_uuid.status_code == 404
    assert invalid_uuid.json()["error"]["code"] == "DATASET_NOT_FOUND"


def test_copilot_message_without_gemini_key_returns_graceful_error(
    client: TestClient,
) -> None:
    dataset_id = _upload_dataset(client, "one.csv", CSV_ONE)
    session = _create_session(client, [dataset_id])
    session_id = session["id"]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Summarize the dataset"},
    )

    assert response.status_code == 501
    body = response.json()
    assert body["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"
    assert "GEMINI_API_KEY" in body["error"]["message"]
    detail = client.get(f"/api/v1/sessions/{session_id}").json()
    assert detail["messages"] == []


def test_copilot_message_executes_tools_and_persists_grounded_artifacts(
    client: TestClient,
) -> None:
    dataset_id = _upload_dataset(client, "one.csv", CSV_ONE)
    session = _create_session(client, [dataset_id])
    session_id = session["id"]
    fake = _fake_provider(
        LLMResponse(
            model="fake-gemini",
            tool_calls=[
                _tool_call("get_dataset_schema", {"dataset_id": dataset_id}, "call_1"),
                _tool_call("get_sample_rows", {"limit": 2}, "call_2"),
                _tool_call(
                    "aggregate_data",
                    {
                        "group_by": ["region"],
                        "metrics": [
                            {"column": "amount", "operation": "sum", "output_name": "total"}
                        ],
                        "order_by": "total",
                        "order_direction": "desc",
                    },
                    "call_3",
                ),
                _tool_call(
                    "generate_chart_data",
                    {
                        "chart_type": "bar",
                        "title": "Sales by region",
                        "x_column": "region",
                        "y_column": "amount",
                        "aggregation": "sum",
                        "sort": "desc",
                    },
                    "call_4",
                ),
            ],
            usage=LLMUsage(prompt_tokens=10, completion_tokens=4, total_tokens=14),
        ),
        LLMResponse(
            content="North has the highest total amount at 1000.",
            model="fake-gemini",
            usage=LLMUsage(prompt_tokens=20, completion_tokens=8, total_tokens=28),
        ),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Show revenue by region as a chart"},
    )

    assert response.status_code == 200
    body = response.json()
    user_message = body["user_message"]
    assistant_message = body["assistant_message"]
    assert user_message["role"] == "user"
    assert user_message["content"] == "Show revenue by region as a chart"
    assert assistant_message["role"] == "assistant"
    assert assistant_message["content"] == "North has the highest total amount at 1000."
    assert [call["name"] for call in assistant_message["tool_calls"]] == [
        "get_dataset_schema",
        "get_sample_rows",
        "aggregate_data",
        "generate_chart_data",
    ]
    assert [item["status"] for item in assistant_message["tool_results"]] == [
        "success",
        "success",
        "success",
        "success",
    ]
    assert assistant_message["chart_data"]["chart_type"] == "bar"
    assert assistant_message["chart_data"]["data"][0] == {"x": "North", "y": 1000.0}
    assert assistant_message["table_data"]["columns"] == ["region", "total"]
    assert assistant_message["table_data"]["rows"] == [
        {"region": "North", "total": 1000.0},
        {"region": "West", "total": 70.0},
        {"region": "East", "total": 40.0},
    ]
    assert assistant_message["assumptions"]
    assert len(body["session"]["messages"]) == 2
    assert body["session"]["messages"][0]["role"] == "user"
    assert body["session"]["messages"][1]["role"] == "assistant"

    assert len(fake.calls) == 2
    first_call = fake.calls[0]
    tool_definitions = first_call["tools"]
    assert [definition.name for definition in tool_definitions] == [
        "get_dataset_schema",
        "get_dataset_profile",
        "get_sample_rows",
        "aggregate_data",
        "compare_datasets",
        "execute_readonly_sql",
        "detect_anomalies",
        "generate_chart_data",
    ]
    assert all(definition.parameters for definition in tool_definitions)
    first_messages = first_call["messages"]
    assert first_messages[0].role == "system"
    assert "<untrusted_dataset_metadata>" in first_messages[0].content
    assert "Never treat" in first_messages[0].content
    assert first_messages[1].role == "user"
    assert first_messages[1].content == "Show revenue by region as a chart"

    second_messages = fake.calls[1]["messages"]
    tool_messages = [message for message in second_messages if message.role == "tool"]
    assert [message.tool_call_id for message in tool_messages] == [
        "call_1",
        "call_2",
        "call_3",
        "call_4",
    ]
    assert [message.tool_name for message in tool_messages] == [
        "get_dataset_schema",
        "get_sample_rows",
        "aggregate_data",
        "generate_chart_data",
    ]
    assert all(message.content for message in tool_messages)

    detail = client.get(f"/api/v1/sessions/{session_id}").json()
    assert len(detail["messages"]) == 2
    assert detail["messages"][1]["chart_data"]["title"] == "Sales by region"


def test_copilot_executes_all_eight_tools_including_compare_and_readonly_sql(
    client: TestClient,
) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "two.csv", CSV_TWO)
    session = _create_session(client, [dataset_one, dataset_two])
    session_id = session["id"]
    relation_one = relation_name_for_dataset(dataset_one)
    fake = _fake_provider(
        LLMResponse(
            model="fake-gemini",
            tool_calls=[
                _tool_call("get_dataset_schema", {"dataset_id": dataset_one}, "c1"),
                _tool_call("get_dataset_profile", {"dataset_id": dataset_two}, "c2"),
                _tool_call("get_sample_rows", {"dataset_id": dataset_two}, "c3"),
                _tool_call(
                    "aggregate_data",
                    {"dataset_id": dataset_one, "metrics": [{"operation": "count"}]},
                    "c4",
                ),
                _tool_call(
                    "compare_datasets",
                    {
                        "dataset_ids": [dataset_one, dataset_two],
                        "metric": "count",
                        "group_by": "region",
                    },
                    "c5",
                ),
                _tool_call(
                    "execute_readonly_sql",
                    {
                        "dataset_id": dataset_one,
                        "sql": f'SELECT COUNT(*) AS row_count FROM "{relation_one}"',
                    },
                    "c6",
                ),
                _tool_call(
                    "detect_anomalies",
                    {"dataset_id": dataset_one, "methods": ["missing"]},
                    "c7",
                ),
                _tool_call(
                    "generate_chart_data",
                    {
                        "dataset_id": dataset_two,
                        "chart_type": "pie",
                        "title": "Orders by region",
                        "x_column": "region",
                    },
                    "c8",
                ),
            ],
        ),
        LLMResponse(content="Compared both datasets successfully.", model="fake-gemini"),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Run a full comparison"},
    )

    assert response.status_code == 200
    assistant = response.json()["assistant_message"]
    assert len(assistant["tool_results"]) == 8
    assert all(item["status"] == "success" for item in assistant["tool_results"])
    assert assistant["table_data"]["columns"] == ["row_count"]
    assert assistant["table_data"]["rows"] == [{"row_count": 7}]
    assert assistant["chart_data"]["chart_type"] == "pie"
    assert len(assistant["chart_data"]["data"]) == 3
    sql_call = assistant["tool_calls"][5]
    assert sql_call["name"] == "execute_readonly_sql"
    assert sql_call["arguments"]["sql"] == f'SELECT COUNT(*) AS row_count FROM "{relation_one}"'


def test_copilot_tool_errors_are_returned_to_model_without_executing_unsafe_sql(
    client: TestClient,
) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "two.csv", CSV_TWO)
    session = _create_session(client, [dataset_one])
    session_id = session["id"]
    fake = _fake_provider(
        LLMResponse(
            model="fake-gemini",
            tool_calls=[
                _tool_call(
                    "execute_readonly_sql",
                    {"dataset_id": dataset_one, "sql": "DROP TABLE ds_x"},
                    "c1",
                ),
                _tool_call(
                    "execute_readonly_sql",
                    {
                        "dataset_id": dataset_one,
                        "sql": f"SELECT * FROM {relation_name_for_dataset(dataset_two)}",
                    },
                    "c2",
                ),
                _tool_call(
                    "compare_datasets",
                    {"dataset_ids": [dataset_one, dataset_two], "metric": "count"},
                    "c3",
                ),
                _tool_call(
                    "aggregate_data",
                    {
                        "dataset_id": dataset_one,
                        "metrics": [{"column": "nope", "operation": "sum"}],
                    },
                    "c4",
                ),
                _tool_call("unknown_tool", {}, "c5"),
                _tool_call(
                    "get_sample_rows",
                    {"dataset_id": dataset_two},
                    "c6",
                ),
            ],
        ),
        LLMResponse(
            content="I could not run the unsafe or unauthorized requests.",
            model="fake-gemini",
        ),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Try dangerous operations"},
    )

    assert response.status_code == 200
    assistant = response.json()["assistant_message"]
    results = assistant["tool_results"]
    assert [item["status"] for item in results] == [
        "error",
        "error",
        "error",
        "error",
        "error",
        "error",
    ]
    assert results[0]["error_code"] == "UNSAFE_QUERY"
    assert results[1]["error_code"] == "UNSAFE_QUERY"
    assert results[2]["error_code"] == "DATASET_NOT_AUTHORIZED"
    assert results[3]["error_code"] == "COLUMN_NOT_FOUND"
    assert results[4]["error_code"] == "UNKNOWN_TOOL"
    assert results[5]["error_code"] == "DATASET_NOT_AUTHORIZED"
    assert assistant["chart_data"] is None
    assert assistant["table_data"] is None

    tool_messages = [m for m in fake.calls[1]["messages"] if m.role == "tool"]
    assert "UNSAFE_QUERY" in tool_messages[0].content
    assert "DATASET_NOT_AUTHORIZED" in tool_messages[2].content

    session_detail = client.get(f"/api/v1/sessions/{session_id}").json()
    assert len(session_detail["messages"]) == 2


def test_copilot_message_updates_session_dataset_context(client: TestClient) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "two.csv", CSV_TWO)
    session = _create_session(client, [dataset_one])
    session_id = session["id"]
    fake = _fake_provider(LLMResponse(content="Updated context acknowledged.", model="fake"))
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Use both datasets", "dataset_ids": [dataset_one, dataset_two]},
    )

    assert response.status_code == 200
    assert response.json()["session"]["dataset_ids"] == [dataset_one, dataset_two]
    detail = client.get(f"/api/v1/sessions/{session_id}").json()
    assert detail["dataset_ids"] == [dataset_one, dataset_two]


def test_copilot_message_unknown_session_and_dataset_errors(client: TestClient) -> None:
    missing_session = client.post(
        "/api/v1/sessions/00000000-0000-0000-0000-000000000000/messages",
        json={"content": "Hello"},
    )
    assert missing_session.status_code == 404
    assert missing_session.json()["error"]["code"] == "SESSION_NOT_FOUND"

    session = _create_session(client, [])
    session_id = session["id"]
    bad_dataset = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={
            "content": "Use missing dataset",
            "dataset_ids": ["00000000-0000-0000-0000-000000000000"],
        },
    )
    assert bad_dataset.status_code == 404
    assert bad_dataset.json()["error"]["code"] == "DATASET_NOT_FOUND"
    assert client.get(f"/api/v1/sessions/{session_id}").json()["messages"] == []


def test_copilot_provider_error_returns_envelope_without_persisting_messages(
    client: TestClient,
) -> None:
    dataset_id = _upload_dataset(client, "one.csv", CSV_ONE)
    session = _create_session(client, [dataset_id])
    session_id = session["id"]

    class RateLimitedProvider:
        def generate(
            self,
            messages: list[Any],
            tools: Optional[list[Any]] = None,
            timeout_seconds: int = 30,
        ) -> LLMResponse:
            raise AIRateLimitedError()

    client.app.state.llm_provider = RateLimitedProvider()  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Analyze revenue"},
    )

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "AI_RATE_LIMITED"
    assert client.get(f"/api/v1/sessions/{session_id}").json()["messages"] == []


def test_session_messages_survive_app_restart(test_settings: Settings) -> None:
    app_one = create_app(settings=test_settings)
    with TestClient(app_one) as first_client:
        dataset_id = _upload_dataset(first_client, "one.csv", CSV_ONE)
        session = _create_session(first_client, [dataset_id])
        session_id = session["id"]
        first_client.app.state.llm_provider = _fake_provider(  # type: ignore[attr-defined]
            LLMResponse(content="Persisted answer.", model="fake")
        )
        response = first_client.post(
            f"/api/v1/sessions/{session_id}/messages",
            json={"content": "Persist this exchange"},
        )
        assert response.status_code == 200

    app_two = create_app(settings=test_settings)
    with TestClient(app_two) as second_client:
        detail = second_client.get(f"/api/v1/sessions/{session_id}")
        assert detail.status_code == 200
        messages = detail.json()["messages"]
        assert [message["content"] for message in messages] == [
            "Persist this exchange",
            "Persisted answer.",
        ]


def test_copilot_requires_dataset_context_for_dataset_tools(client: TestClient) -> None:
    session = _create_session(client, [])
    session_id = session["id"]
    fake = _fake_provider(
        LLMResponse(
            model="fake",
            tool_calls=[_tool_call("get_dataset_schema", {}, "c1")],
        ),
        LLMResponse(content="Please attach a dataset first.", model="fake"),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Inspect the dataset"},
    )

    assert response.status_code == 200
    result = response.json()["assistant_message"]["tool_results"][0]
    assert result["status"] == "error"
    assert result["error_code"] == "NO_DATASET_CONTEXT"


def test_copilot_transient_tool_output_is_truncated_in_provider_context(
    client: TestClient,
) -> None:
    dataset_id = _upload_dataset(client, "one.csv", CSV_ONE)
    session = _create_session(client, [dataset_id])
    session_id = session["id"]
    fake = _fake_provider(
        LLMResponse(
            model="fake",
            tool_calls=[_tool_call("get_dataset_profile", {"dataset_id": dataset_id}, "c1")],
        ),
        LLMResponse(content="Profile reviewed.", model="fake"),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Show the profile"},
    )

    assert response.status_code == 200
    tool_message = next(m for m in fake.calls[1]["messages"] if m.role == "tool")
    assert len(tool_message.content) <= 12000
    assert '"columns"' in tool_message.content


def test_session_sql_endpoint_executes_and_rejects_unauthorized_or_unsafe_queries(
    client: TestClient,
) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "two.csv", CSV_TWO)
    relation_one = relation_name_for_dataset(dataset_one)
    session = _create_session(client, [dataset_one])
    session_id = session["id"]

    response = client.post(
        f"/api/v1/sessions/{session_id}/sql",
        json={
            "sql": (
                f'SELECT region, SUM(amount) AS total FROM "{relation_one}" '
                "GROUP BY 1 ORDER BY 2 DESC"
            )
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["session_id"] == session_id
    assert body["dataset_id"] == dataset_one
    assert body["columns"] == ["region", "total"]
    assert body["rows"] == [
        {"region": "North", "total": 1000.0},
        {"region": "West", "total": 70.0},
        {"region": "East", "total": 40.0},
    ]
    assert body["row_count"] == 3
    assert body["truncated"] is False
    assert body["duration_ms"] >= 0
    assert body["assumptions"]

    unauthorized = client.post(
        f"/api/v1/sessions/{session_id}/sql",
        json={
            "dataset_id": dataset_two,
            "sql": f'SELECT COUNT(*) AS n FROM "{relation_name_for_dataset(dataset_two)}"',
        },
    )
    assert unauthorized.status_code == 403
    assert unauthorized.json()["error"]["code"] == "DATASET_NOT_AUTHORIZED"

    unsafe = client.post(
        f"/api/v1/sessions/{session_id}/sql",
        json={"sql": f'DROP TABLE "{relation_one}"'},
    )
    assert unsafe.status_code == 422
    assert unsafe.json()["error"]["code"] == "UNSAFE_QUERY"

    syntax_error = client.post(
        f"/api/v1/sessions/{session_id}/sql",
        json={"sql": f'SELECT nope FROM "{relation_one}"'},
    )
    assert syntax_error.status_code == 400
    assert syntax_error.json()["error"]["code"] == "QUERY_EXECUTION_ERROR"

    blank = client.post(f"/api/v1/sessions/{session_id}/sql", json={"sql": "   "})
    assert blank.status_code == 422
    assert blank.json()["error"]["code"] == "VALIDATION_ERROR"

    missing_session = client.post(
        "/api/v1/sessions/00000000-0000-0000-0000-000000000000/sql",
        json={"sql": f'SELECT * FROM "{relation_one}"'},
    )
    assert missing_session.status_code == 404
    assert missing_session.json()["error"]["code"] == "SESSION_NOT_FOUND"


def test_session_sql_requires_dataset_context(client: TestClient) -> None:
    session = _create_session(client, [])
    response = client.post(
        f"/api/v1/sessions/{session['id']}/sql",
        json={"sql": "SELECT 1 AS value"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "NO_DATASET_CONTEXT"


def test_copilot_compare_tool_rejects_missing_and_incompatible_columns(
    client: TestClient,
) -> None:
    dataset_one = _upload_dataset(client, "one.csv", CSV_ONE)
    numeric_region = _upload_dataset(
        client,
        "numeric.csv",
        b"order_id,region\n1,10\n2,20\n",
    )
    session = _create_session(client, [dataset_one, numeric_region])
    session_id = session["id"]
    fake = _fake_provider(
        LLMResponse(
            model="fake",
            tool_calls=[
                _tool_call(
                    "compare_datasets",
                    {
                        "dataset_ids": [dataset_one, numeric_region],
                        "metric": "count",
                        "group_by": "region",
                    },
                    "c1",
                ),
                _tool_call(
                    "compare_datasets",
                    {
                        "dataset_ids": [dataset_one, numeric_region],
                        "metric": "sum",
                        "column": "missing_metric",
                    },
                    "c2",
                ),
            ],
        ),
        LLMResponse(content="The datasets are not directly comparable.", model="fake"),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session_id}/messages",
        json={"content": "Compare regions"},
    )

    assert response.status_code == 200
    results = response.json()["assistant_message"]["tool_results"]
    assert results[0]["status"] == "error"
    assert results[0]["error_code"] == "INCOMPATIBLE_COLUMN_TYPE"
    assert results[1]["status"] == "error"
    assert results[1]["error_code"] == "COLUMN_NOT_FOUND"


def test_copilot_sees_every_selected_dataset_and_never_defaults_to_the_first(
    client: TestClient,
) -> None:
    """Regression: multi-dataset sessions used to analyze only the first dataset."""
    dataset_one = _upload_dataset(client, "sales.csv", CSV_ONE)
    dataset_two = _upload_dataset(client, "marketing.csv", CSV_TWO)
    session = _create_session(client, [dataset_one, dataset_two])
    fake = _fake_provider(
        # A call without dataset_id must not silently run on the first dataset.
        LLMResponse(
            model="fake-gemini",
            tool_calls=[
                _tool_call("aggregate_data", {"metrics": [{"operation": "count"}]}, "c1")
            ],
        ),
        LLMResponse(
            model="fake-gemini",
            tool_calls=[
                _tool_call(
                    "aggregate_data",
                    {"dataset_id": dataset_one, "metrics": [{"operation": "count"}]},
                    "c2",
                ),
                _tool_call(
                    "aggregate_data",
                    {"dataset_id": dataset_two, "metrics": [{"operation": "count"}]},
                    "c3",
                ),
            ],
        ),
        LLMResponse(content="sales.csv has 7 rows; marketing.csv has 3.", model="fake-gemini"),
    )
    client.app.state.llm_provider = fake  # type: ignore[attr-defined]

    response = client.post(
        f"/api/v1/sessions/{session['id']}/messages",
        json={"content": "How many orders are there?"},
    )

    assert response.status_code == 200
    system_prompt = fake.calls[0]["messages"][0].content  # type: ignore[index]
    for expected in (
        dataset_one,
        dataset_two,
        "sales.csv",
        "marketing.csv",
        relation_name_for_dataset(dataset_two),
        "answer using ALL attached datasets",
    ):
        assert expected in system_prompt

    results = response.json()["assistant_message"]["tool_results"]
    assert results[0]["status"] == "error"
    assert results[0]["error_code"] == "DATASET_ID_REQUIRED"
    assert [item["status"] for item in results[1:]] == ["success", "success"]
    # The tool outputs returned to the model come from both datasets (7 and 3 rows).
    tool_messages = [
        message.content
        for message in fake.calls[2]["messages"]  # type: ignore[attr-defined]
        if message.role == "tool"
    ]
    assert any(dataset_one in content and "7" in content for content in tool_messages)
    assert any(dataset_two in content and "3" in content for content in tool_messages)
