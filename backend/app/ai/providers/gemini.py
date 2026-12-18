"""Google Gemini adapter implementing the provider-agnostic ``LLMProvider`` protocol."""

import logging
import time
from typing import Any, Callable, Optional

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.ai.providers.base import LLMMessage, LLMResponse, LLMToolCall, LLMToolSpec, LLMUsage
from app.core.exceptions import AIProviderError, AIRateLimitedError

logger = logging.getLogger(__name__)

RETRYABLE_STATUS = {429, 500, 502, 503, 504}


def _to_contents(messages: list[LLMMessage]) -> tuple[Optional[str], list[types.Content]]:
    """Map normalized messages onto Gemini system instruction + contents."""
    system_parts: list[str] = []
    contents: list[types.Content] = []
    pending_responses: list[types.Part] = []

    def flush_responses() -> None:
        if pending_responses:
            contents.append(types.Content(role="user", parts=list(pending_responses)))
            pending_responses.clear()

    for msg in messages:
        if msg.role == "system":
            system_parts.append(msg.content)
            continue
        if msg.role == "tool":
            pending_responses.append(
                types.Part.from_function_response(
                    name=msg.name or "tool", response={"result": msg.content}
                )
            )
            continue
        flush_responses()
        if msg.role == "assistant":
            if isinstance(msg.provider_payload, types.Content):
                contents.append(msg.provider_payload)
                continue
            parts: list[types.Part] = []
            if msg.content:
                parts.append(types.Part(text=msg.content))
            for call in msg.tool_calls:
                fn_call = types.FunctionCall(name=call.name, args=call.arguments)
                parts.append(types.Part(function_call=fn_call))
            if parts:
                contents.append(types.Content(role="model", parts=parts))
        else:
            contents.append(types.Content(role="user", parts=[types.Part(text=msg.content)]))
    flush_responses()
    return ("\n\n".join(system_parts) or None), contents


def _tools(specs: Optional[list[LLMToolSpec]]) -> Optional[list[Any]]:
    if not specs:
        return None
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name=s.name, description=s.description, parameters_json_schema=s.parameters
                )
                for s in specs
            ]
        )
    ]


def _normalize(response: types.GenerateContentResponse, model: str) -> LLMResponse:
    candidate = response.candidates[0] if response.candidates else None
    content = candidate.content if candidate else None
    texts: list[str] = []
    calls: list[LLMToolCall] = []
    for part in (content.parts or []) if content else []:
        if part.function_call is not None:
            calls.append(
                LLMToolCall(
                    id=part.function_call.id,
                    name=part.function_call.name or "",
                    arguments=dict(part.function_call.args or {}),
                )
            )
        elif part.text and not part.thought:
            texts.append(part.text)
    usage = response.usage_metadata
    return LLMResponse(
        content="".join(texts) or None,
        tool_calls=calls,
        model=response.model_version or model,
        usage=LLMUsage(
            prompt_tokens=(usage.prompt_token_count or 0) if usage else 0,
            completion_tokens=(usage.candidates_token_count or 0) if usage else 0,
            total_tokens=(usage.total_token_count or 0) if usage else 0,
        ),
        provider_payload=content,
    )


class GeminiProvider:
    """Calls Gemini with manual (server-controlled) function calling and bounded retries."""

    def __init__(
        self,
        api_key: str,
        model: str,
        max_retries: int = 2,
        backoff_seconds: float = 1.0,
        client: Optional[Any] = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._client = client or genai.Client(api_key=api_key)
        self._model = model
        self._max_retries = max_retries
        self._backoff = backoff_seconds
        self._sleep = sleep

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[LLMToolSpec]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        system, contents = _to_contents(messages)
        config = types.GenerateContentConfig(
            system_instruction=system,
            tools=_tools(tools),
            # The orchestrator executes tools itself; the SDK must never auto-call anything.
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            temperature=0.1,
            http_options=types.HttpOptions(timeout=timeout_seconds * 1000),
        )
        attempt = 0
        while True:
            started = time.monotonic()
            try:
                response = self._client.models.generate_content(
                    model=self._model, contents=contents, config=config
                )
            except genai_errors.APIError as exc:
                status = int(getattr(exc, "code", 0) or 0)
                if status in RETRYABLE_STATUS and attempt < self._max_retries:
                    attempt += 1
                    self._sleep(self._backoff * (2 ** (attempt - 1)))
                    continue
                logger.warning("Gemini request failed", extra={"extra_fields": {"status": status}})
                if status == 429:
                    raise AIRateLimitedError() from exc
                if status in (400, 401, 403):
                    raise AIProviderError(
                        "The AI provider rejected the request. Check GEMINI_API_KEY and "
                        "GEMINI_MODEL."
                    ) from exc
                raise AIProviderError() from exc
            except httpx.TimeoutException as exc:
                if attempt < self._max_retries:
                    attempt += 1
                    self._sleep(self._backoff * (2 ** (attempt - 1)))
                    continue
                raise AIProviderError("The AI provider timed out.") from exc
            except httpx.HTTPError as exc:
                raise AIProviderError("The AI provider could not be reached.") from exc
            result = _normalize(response, self._model)
            logger.info(
                "Gemini response",
                extra={
                    "extra_fields": {
                        "model": result.model,
                        "latency_ms": int((time.monotonic() - started) * 1000),
                        "prompt_tokens": result.usage.prompt_tokens,
                        "completion_tokens": result.usage.completion_tokens,
                        "tool_calls": [c.name for c in result.tool_calls],
                    }
                },
            )
            return result
