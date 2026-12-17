from types import SimpleNamespace
from typing import Any, Optional

import httpx
import pytest
from google.genai import errors as genai_errors

from app.ai.providers.base import (
    LLMMessage,
    LLMToolCall,
    LLMToolDefinition,
)
from app.ai.providers.factory import create_llm_provider
from app.ai.providers.gemini import GeminiProvider
from app.core.config import Settings
from app.core.exceptions import (
    AIInvalidOutputError,
    AIProviderError,
    AIRateLimitedError,
)


def _make_response(
    parts: list[Any],
    *,
    model: str = "gemini-test-model",
    prompt_tokens: int = 3,
    completion_tokens: int = 5,
    total_tokens: int = 8,
) -> Any:
    candidate = SimpleNamespace(content=SimpleNamespace(parts=parts))
    usage = SimpleNamespace(
        prompt_token_count=prompt_tokens,
        candidates_token_count=completion_tokens,
        total_token_count=total_tokens,
    )
    return SimpleNamespace(
        candidates=[candidate],
        usage_metadata=usage,
        model=model,
    )


def _text_part(text: str) -> Any:
    return SimpleNamespace(text=text, function_call=None)


def _function_part(name: str, args: Optional[dict[str, Any]], call_id: Optional[str]) -> Any:
    return SimpleNamespace(
        text=None,
        function_call=SimpleNamespace(name=name, args=args, id=call_id),
    )


class _MockModels:
    def __init__(self, effects: list[Any]) -> None:
        self.effects = effects
        self.calls: list[dict[str, Any]] = []

    def generate_content(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        effect = self.effects.pop(0)
        if isinstance(effect, Exception):
            raise effect
        return effect


class _MockClient:
    def __init__(self, effects: list[Any]) -> None:
        self.models = _MockModels(effects)


def test_gemini_provider_converts_messages_tools_and_parses_tool_calls(
    test_settings: Settings,
) -> None:
    response = _make_response(
        [
            _function_part(
                "get_dataset_schema",
                {"dataset_id": "dataset-1"},
                "call-abc",
            ),
            _text_part("Let me inspect the dataset."),
        ]
    )
    mock_client = _MockClient([response])
    provider = GeminiProvider(
        test_settings,
        client=mock_client,
        sleep_func=lambda _: None,
    )
    messages = [
        LLMMessage(role="system", content="Security rules apply."),
        LLMMessage(role="user", content="What columns exist?"),
        LLMMessage(
            role="assistant",
            content="Checking.",
            tool_calls=[
                LLMToolCall(
                    id="call-prev",
                    name="get_sample_rows",
                    arguments={"limit": 2},
                )
            ],
        ),
        LLMMessage(
            role="tool",
            content='{"columns": ["region"], "rows": [{"region": "West"}]}',
            tool_call_id="call-prev",
            tool_name="get_sample_rows",
        ),
        LLMMessage(role="user", content="Now write SQL."),
    ]
    tools = [
        LLMToolDefinition(
            name="get_dataset_schema",
            description="Get schema",
            parameters={"type": "object", "properties": {}},
        )
    ]

    result = provider.generate(messages, tools=tools, timeout_seconds=12)

    assert len(mock_client.models.calls) == 1
    call = mock_client.models.calls[0]
    assert call["model"] == test_settings.gemini_model
    config = call["config"]
    assert config.system_instruction == "Security rules apply."
    assert config.temperature == 0.1
    assert config.http_options.timeout == 12000
    assert config.tools is not None
    declarations = config.tools[0].function_declarations
    assert declarations[0].name == "get_dataset_schema"
    assert declarations[0].parameters_json_schema == {"type": "object", "properties": {}}

    contents = call["contents"]
    assert [content.role for content in contents] == ["user", "model", "user", "user"]
    assert contents[0].parts[0].text == "What columns exist?"
    assert contents[1].parts[0].text == "Checking."
    function_call = contents[1].parts[1].function_call
    assert function_call.id == "call-prev"
    assert function_call.name == "get_sample_rows"
    assert function_call.args == {"limit": 2}
    function_response = contents[2].parts[0].function_response
    assert function_response.id == "call-prev"
    assert function_response.name == "get_sample_rows"
    assert function_response.response == {
        "columns": ["region"],
        "rows": [{"region": "West"}],
    }
    assert contents[3].parts[0].text == "Now write SQL."

    assert result.content == "Let me inspect the dataset."
    assert len(result.tool_calls) == 1
    parsed_call = result.tool_calls[0]
    assert parsed_call.id == "call-abc"
    assert parsed_call.name == "get_dataset_schema"
    assert parsed_call.arguments == {"dataset_id": "dataset-1"}
    assert result.model == "gemini-test-model"
    assert result.usage.prompt_tokens == 3
    assert result.usage.completion_tokens == 5
    assert result.usage.total_tokens == 8


def test_gemini_provider_assigns_call_id_when_provider_omits_it(
    test_settings: Settings,
) -> None:
    response = _make_response(
        [
            _function_part("get_dataset_profile", None, None),
        ]
    )
    mock_client = _MockClient([response])
    provider = GeminiProvider(test_settings, client=mock_client, sleep_func=lambda _: None)

    result = provider.generate([LLMMessage(role="user", content="Profile")])

    assert result.content is None
    assert len(result.tool_calls) == 1
    assert result.tool_calls[0].id.startswith("call_")
    assert result.tool_calls[0].arguments == {}


def test_gemini_provider_retries_transient_rate_limit_with_backoff(
    test_settings: Settings,
) -> None:
    settings = test_settings.model_copy(
        update={
            "llm_max_retries": 2,
            "llm_retry_backoff_seconds": 0.25,
        }
    )
    mock_client = _MockClient(
        [
            genai_errors.APIError(429, {}),
            genai_errors.APIError(503, {}),
            _make_response([_text_part("Recovered")]),
        ]
    )
    sleeps: list[float] = []
    provider = GeminiProvider(settings, client=mock_client, sleep_func=sleeps.append)

    result = provider.generate([LLMMessage(role="user", content="Hello")])

    assert result.content == "Recovered"
    assert len(mock_client.models.calls) == 3
    assert sleeps == [0.25, 0.5]


def test_gemini_provider_raises_rate_limited_after_retries_exhausted(
    test_settings: Settings,
) -> None:
    settings = test_settings.model_copy(
        update={"llm_max_retries": 1, "llm_retry_backoff_seconds": 0.0}
    )
    mock_client = _MockClient(
        [
            genai_errors.APIError(429, {}),
            genai_errors.APIError(429, {}),
        ]
    )
    provider = GeminiProvider(settings, client=mock_client, sleep_func=lambda _: None)

    with pytest.raises(AIRateLimitedError) as exc_info:
        provider.generate([LLMMessage(role="user", content="Hello")])

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "AI_RATE_LIMITED"
    assert len(mock_client.models.calls) == 2


def test_gemini_provider_raises_provider_error_for_server_and_client_errors(
    test_settings: Settings,
) -> None:
    settings = test_settings.model_copy(
        update={"llm_max_retries": 1, "llm_retry_backoff_seconds": 0.0}
    )
    server_client = _MockClient(
        [
            genai_errors.APIError(500, {}),
            genai_errors.APIError(500, {}),
        ]
    )
    server_provider = GeminiProvider(settings, client=server_client, sleep_func=lambda _: None)
    with pytest.raises(AIProviderError) as server_error:
        server_provider.generate([LLMMessage(role="user", content="Hello")])
    assert server_error.value.code == "AI_PROVIDER_ERROR"
    assert len(server_client.models.calls) == 2

    client_mock = _MockClient([genai_errors.APIError(400, {})])
    client_provider = GeminiProvider(settings, client=client_mock, sleep_func=lambda _: None)
    with pytest.raises(AIProviderError):
        client_provider.generate([LLMMessage(role="user", content="Hello")])
    assert len(client_mock.models.calls) == 1


def test_gemini_provider_retries_timeout_then_returns_error(
    test_settings: Settings,
) -> None:
    settings = test_settings.model_copy(
        update={"llm_max_retries": 1, "llm_retry_backoff_seconds": 0.0}
    )
    mock_client = _MockClient(
        [
            httpx.ReadTimeout("timeout"),
            _make_response([_text_part("After timeout")]),
        ]
    )
    provider = GeminiProvider(settings, client=mock_client, sleep_func=lambda _: None)

    result = provider.generate([LLMMessage(role="user", content="Hello")])

    assert result.content == "After timeout"
    assert len(mock_client.models.calls) == 2


def test_gemini_provider_rejects_empty_or_malformed_responses(
    test_settings: Settings,
) -> None:
    empty_provider = GeminiProvider(
        test_settings,
        client=_MockClient([_make_response([])]),
        sleep_func=lambda _: None,
    )
    with pytest.raises(AIInvalidOutputError):
        empty_provider.generate([LLMMessage(role="user", content="Hello")])

    bad_tool_response = SimpleNamespace(
        candidates=[
            SimpleNamespace(
                content=SimpleNamespace(
                    parts=[
                        SimpleNamespace(
                            text=None,
                            function_call=SimpleNamespace(name=None, args={}, id=None),
                        )
                    ]
                )
            )
        ],
        usage_metadata=None,
        model=None,
    )
    bad_tool_provider = GeminiProvider(
        test_settings,
        client=_MockClient([bad_tool_response]),
        sleep_func=lambda _: None,
    )
    with pytest.raises(AIInvalidOutputError):
        bad_tool_provider.generate([LLMMessage(role="user", content="Hello")])


def test_gemini_provider_rejects_missing_messages(test_settings: Settings) -> None:
    provider = GeminiProvider(
        test_settings,
        client=_MockClient([]),
        sleep_func=lambda _: None,
    )
    with pytest.raises(AIInvalidOutputError):
        provider.generate([])


def test_gemini_provider_two_round_tool_call_cycle(
    test_settings: Settings,
) -> None:
    """Test the complete tool-calling cycle: Gemini requests tool -> executed -> result returned -> Gemini produces final answer."""

    first_response_parts = [
        _function_part(
            "get_dataset_schema",
            {"dataset_id": "dataset-1"},
            "call-1",
        ),
        _text_part("Let me check the schema."),
    ]
    second_response_parts = [
        _text_part("The dataset has a 'region' column."),
    ]

    mock_client = _MockClient(
        [
            _make_response(first_response_parts),
            _make_response(second_response_parts),
        ]
    )
    provider = GeminiProvider(
        test_settings,
        client=mock_client,
        sleep_func=lambda _: None,
    )

    tools = [
        LLMToolDefinition(
            name="get_dataset_schema",
            description="Get schema",
            parameters={"type": "object", "properties": {"dataset_id": {"type": "string"}}},
        )
    ]

    # First generateContent call: Gemini requests a tool call
    messages_1 = [
        LLMMessage(role="system", content="Security rules apply."),
        LLMMessage(role="user", content="What columns exist?"),
    ]
    result_1 = provider.generate(messages_1, tools=tools, timeout_seconds=12)

    assert len(mock_client.models.calls) == 1
    call_1 = mock_client.models.calls[0]
    assert "config" in call_1
    afc1 = call_1["config"].automatic_function_calling
    # SDK may or may not set automatic_function_calling depending on version/config
    if afc1 is not None:
        assert afc1.disable is True, f"Expected automatic_function_calling.disable=True, got {afc1.disable}"

    assert len(result_1.tool_calls) == 1
    parsed_call_1 = result_1.tool_calls[0]
    assert parsed_call_1.name == "get_dataset_schema"
    assert parsed_call_1.arguments == {"dataset_id": "dataset-1"}

    # Simulate the orchestrator: execute the tool and send the result back
    # For the test, we directly call generate again with the tool result message

    # Second generateContent call: Gemini receives the tool result and produces a final answer
    messages_2 = [
        LLMMessage(role="system", content="Security rules apply."),
        LLMMessage(role="user", content="What columns exist?"),
        LLMMessage(
            role="assistant",
            content="Let me check.",
            tool_calls=[
                LLMToolCall(
                    id="call-1",
                    name="get_dataset_schema",
                    arguments={"dataset_id": "dataset-1"},
                )
            ],
        ),
        LLMMessage(
            role="tool",
            content='{"columns": ["region"], "rows": [{"region": "West"}]}',
            tool_call_id="call-1",
            tool_name="get_dataset_schema",
        ),
    ]
    result_2 = provider.generate(messages_2, tools=tools, timeout_seconds=12)

    assert len(mock_client.models.calls) == 2
    call_2 = mock_client.models.calls[1]
    afc2 = call_2["config"].automatic_function_calling
    assert afc2 is not None and afc2.disable is True

    assert len(result_2.tool_calls) == 0, f"Expected no tool calls, got {len(result_2.tool_calls)}"
    assert result_2.content == "The dataset has a 'region' column."
    assert result_2.model == "gemini-test-model"
    assert result_2.usage.prompt_tokens > 0
    assert result_2.usage.completion_tokens > 0


def test_factory_creates_gemini_provider_when_key_present(
    test_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mock_client = _MockClient([])
    monkeypatch.setattr(
        "app.ai.providers.gemini.genai.Client",
        lambda **kwargs: mock_client,
    )
    settings = test_settings.model_copy(update={"gemini_api_key": "test-api-key"})

    provider = create_llm_provider(settings)

    assert isinstance(provider, GeminiProvider)
