from typing import Any

import pytest
from google.genai import errors, types

from app.ai.providers.base import LLMMessage, LLMToolCall, LLMToolSpec
from app.ai.providers.gemini import GeminiProvider
from app.core.exceptions import AIProviderError, AIRateLimitedError


class FakeModels:
    def __init__(self, outcomes: list[Any]) -> None:
        self.outcomes = outcomes
        self.calls: list[dict[str, Any]] = []

    def generate_content(self, **kwargs: Any) -> types.GenerateContentResponse:
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome  # type: ignore[no-any-return]


class FakeClient:
    def __init__(self, outcomes: list[Any]) -> None:
        self.models = FakeModels(outcomes)


def _response(*parts: types.Part) -> types.GenerateContentResponse:
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=list(parts)))],
        usage_metadata=types.GenerateContentResponseUsageMetadata(
            prompt_token_count=10, candidates_token_count=5, total_token_count=15
        ),
        model_version="gemini-test",
    )


def _provider(outcomes: list[Any], retries: int = 2) -> tuple[GeminiProvider, FakeClient]:
    client = FakeClient(outcomes)
    sleeps: list[float] = []
    provider = GeminiProvider("k", "gemini-x", max_retries=retries, client=client,
                              sleep=sleeps.append)
    return provider, client


TOOL = LLMToolSpec(name="run_readonly_sql", description="d",
                   parameters={"type": "object", "properties": {"sql": {"type": "string"}}})


def test_gemini_maps_messages_tools_and_normalizes_function_calls() -> None:
    fc = types.Part(function_call=types.FunctionCall(id="c1", name="run_readonly_sql",
                                                     args={"sql": "SELECT 1"}))
    thought = types.Part(text="secret reasoning", thought=True)
    provider, client = _provider([_response(thought, fc)])
    prior = types.Content(role="model", parts=[types.Part(text="earlier")])
    result = provider.generate(
        [
            LLMMessage(role="system", content="sys"),
            LLMMessage(role="user", content="ctx"),
            LLMMessage(role="assistant", content="ignored", provider_payload=prior),
            LLMMessage(role="tool", name="a", content="r1"),
            LLMMessage(role="tool", name="b", content="r2"),
            LLMMessage(role="user", content="q"),
        ],
        tools=[TOOL],
        timeout_seconds=7,
    )
    call = client.models.calls[0]
    config: types.GenerateContentConfig = call["config"]
    assert config.system_instruction == "sys"
    assert config.automatic_function_calling.disable is True  # type: ignore[union-attr]
    assert config.http_options.timeout == 7000  # type: ignore[union-attr]
    decl = config.tools[0].function_declarations[0]  # type: ignore[index,union-attr]
    assert decl.name == "run_readonly_sql"
    contents: list[types.Content] = call["contents"]
    assert [c.role for c in contents] == ["user", "model", "user", "user"]
    assert contents[1] is prior  # provider payload replayed verbatim (thought signatures)
    assert [p.function_response.name for p in contents[2].parts] == ["a", "b"]  # type: ignore[union-attr]
    assert result.tool_calls == [LLMToolCall(id="c1", name="run_readonly_sql",
                                             arguments={"sql": "SELECT 1"})]
    assert result.content is None  # thought text is never surfaced
    assert result.usage.total_tokens == 15 and result.model == "gemini-test"


def test_gemini_retries_transient_errors_then_succeeds() -> None:
    provider, client = _provider([
        errors.ClientError(429, {"error": {"message": "quota"}}),
        errors.ServerError(503, {"error": {"message": "busy"}}),
        _response(types.Part(text="answer")),
    ])
    assert provider.generate([LLMMessage(role="user", content="q")]).content == "answer"
    assert len(client.models.calls) == 3


def test_gemini_rate_limit_after_retries_raises_429() -> None:
    provider, _ = _provider([errors.ClientError(429, {"error": {}})] * 3, retries=2)
    with pytest.raises(AIRateLimitedError):
        provider.generate([LLMMessage(role="user", content="q")])


def test_gemini_auth_error_is_not_retried_and_hides_details() -> None:
    provider, client = _provider([errors.ClientError(401, {"error": {"message": "bad key xyz"}})])
    with pytest.raises(AIProviderError) as exc:
        provider.generate([LLMMessage(role="user", content="q")])
    assert "GEMINI_API_KEY" in exc.value.message and "xyz" not in exc.value.message
    assert len(client.models.calls) == 1


def test_factory_uses_gemini_only_with_real_key() -> None:
    from app.ai.providers.factory import create_llm_provider
    from app.core.config import Settings
    from app.core.exceptions import ProviderNotConfiguredError

    with pytest.raises(ProviderNotConfiguredError):
        create_llm_provider(Settings(gemini_api_key="your-gemini-api-key-here"))
    with pytest.raises(ProviderNotConfiguredError):
        create_llm_provider(Settings(gemini_api_key=None))
    assert isinstance(create_llm_provider(Settings(gemini_api_key="real-key")), GeminiProvider)
