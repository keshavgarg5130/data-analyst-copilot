import json
import logging
import time
import uuid
from typing import Any, Callable, Optional

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from app.ai.providers.base import (
    LLMMessage,
    LLMResponse,
    LLMToolCall,
    LLMToolDefinition,
    LLMUsage,
)
from app.core.config import Settings
from app.core.exceptions import (
    AIInvalidOutputError,
    AIProviderError,
    AIRateLimitedError,
    ProviderNotConfiguredError,
)

logger = logging.getLogger(__name__)

_SANITIZED_ERROR_FIELDS = {"model", "request_id", "status_code", "error_type"}


class GeminiProvider:
    """Google Gemini adapter using the official google-genai SDK."""

    def __init__(
        self,
        settings: Settings,
        *,
        client: Optional[Any] = None,
        sleep_func: Callable[[float], None] = time.sleep,
    ) -> None:
        self._settings = settings
        self._model = settings.gemini_model
        self._timeout_seconds = settings.llm_timeout_seconds
        self._max_retries = settings.llm_max_retries
        self._retry_backoff_seconds = settings.llm_retry_backoff_seconds
        self._sleep = sleep_func
        if client is not None:
            self._client = client
        else:
            api_key = (settings.gemini_api_key or "").strip()
            if not api_key:
                raise ProviderNotConfiguredError(
                    "gemini",
                    message="Gemini is not configured. Set GEMINI_API_KEY on the backend.",
                )
            self._client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(timeout=int(self._timeout_seconds * 1000)),
            )

    def _build_contents(
        self, messages: list[LLMMessage]
    ) -> tuple[list[types.Content], Optional[str]]:
        system_parts: list[str] = []
        contents: list[types.Content] = []
        pending_tool_responses: list[types.Part] = []

        def flush_tool_responses() -> None:
            if pending_tool_responses:
                contents.append(types.Content(role="user", parts=list(pending_tool_responses)))
                pending_tool_responses.clear()

        for message in messages:
            if message.role == "system":
                flush_tool_responses()
                if message.content.strip():
                    system_parts.append(message.content.strip())
                continue
            if message.role == "tool":
                flush_tool_responses()
                try:
                    parsed_content = json.loads(message.content)
                    response_payload: dict[str, Any] = (
                        parsed_content
                        if isinstance(parsed_content, dict)
                        else {"output": parsed_content}
                    )
                except (TypeError, ValueError):
                    response_payload = {"output": message.content}
                function_response_kwargs: dict[str, Any] = {
                    "name": message.tool_name or "unknown_tool",
                    "response": response_payload,
                }
                if message.tool_call_id:
                    function_response_kwargs["id"] = message.tool_call_id
                pending_tool_responses.append(
                    types.Part(function_response=types.FunctionResponse(**function_response_kwargs))
                )
                continue

            flush_tool_responses()
            if message.role == "assistant":
                parts: list[types.Part] = []
                if message.content:
                    parts.append(types.Part(text=message.content))
                for tool_call in message.tool_calls:
                    signature = tool_call.provider_metadata.get("thought_signature")

                    function_call_part = types.Part(
                        function_call=types.FunctionCall(
                            id=tool_call.id,
                            name=tool_call.name,
                            args=tool_call.arguments,
                        ),
                        thought_signature=signature,
                    )

                    parts.append(function_call_part)
                if parts:
                    contents.append(types.Content(role="model", parts=parts))
                continue
            if message.content:
                contents.append(
                    types.Content(role="user", parts=[types.Part(text=message.content)])
                )

        flush_tool_responses()
        system_instruction = "\n\n".join(system_parts) if system_parts else None
        return contents, system_instruction

    def _build_tools(self, tools: Optional[list[LLMToolDefinition]]) -> Optional[list[Any]]:
        if not tools:
            return None
        declarations = [
            types.FunctionDeclaration(
                name=tool.name,
                description=tool.description,
                parameters_json_schema=tool.parameters,
            )
            for tool in tools
        ]
        return [types.Tool(function_declarations=declarations)]

    @staticmethod
    def _status_code(exc: Exception) -> Optional[int]:
        for attribute in ("code", "status_code"):
            value = getattr(exc, attribute, None)
            if isinstance(value, int):
                return value
        status = getattr(exc, "status", None)
        if isinstance(status, int):
            return status
        return None

    @staticmethod
    def _is_retryable_status(status_code: Optional[int]) -> bool:
        return status_code == 429 or (status_code is not None and 500 <= status_code < 600)

    @staticmethod
    def _parse_response(response: Any, fallback_model: str) -> LLMResponse:
        content_fragments: list[str] = []
        tool_calls: list[LLMToolCall] = []
        candidates = getattr(response, "candidates", None) or []
        for candidate in candidates:
            candidate_content = getattr(candidate, "content", None)
            if candidate_content is None:
                continue
            for part in getattr(candidate_content, "parts", None) or []:
                text = getattr(part, "text", None)
                if isinstance(text, str) and text:
                    content_fragments.append(text)
                function_call = getattr(part, "function_call", None)
                if function_call is not None:
                    name = getattr(function_call, "name", None)
                    if not isinstance(name, str) or not name.strip():
                        raise AIInvalidOutputError(
                            "The AI provider returned a tool call without a name."
                        )
                    raw_args = getattr(function_call, "args", None)
                    if raw_args is None:
                        arguments: dict[str, Any] = {}
                    elif isinstance(raw_args, dict):
                        arguments = dict(raw_args)
                    else:
                        raise AIInvalidOutputError(
                            "The AI provider returned invalid tool arguments."
                        )
                    call_id = getattr(function_call, "id", None)
                    if not isinstance(call_id, str) or not call_id:
                        call_id = f"call_{uuid.uuid4().hex[:16]}"
                    thought_signature = getattr(part, "thought_signature", None)

                    provider_metadata = {}
                    if thought_signature is not None:
                        provider_metadata["thought_signature"] = thought_signature

                    tool_calls.append(
                        LLMToolCall(
                            id=call_id,
                            name=name,
                            arguments=arguments,
                            provider_metadata=provider_metadata,
                        )
                    )

        content = "".join(content_fragments).strip()
        if not content and not tool_calls:
            raise AIInvalidOutputError("The AI provider returned an empty response.")

        usage_metadata = getattr(response, "usage_metadata", None)
        prompt_tokens = int(getattr(usage_metadata, "prompt_token_count", 0) or 0)
        completion_tokens = int(getattr(usage_metadata, "candidates_token_count", 0) or 0)
        total_tokens = int(getattr(usage_metadata, "total_token_count", 0) or 0)
        model_name = getattr(response, "model", None)
        if not isinstance(model_name, str) or not model_name:
            model_name = fallback_model
        return LLMResponse(
            content=content or None,
            tool_calls=tool_calls,
            model=model_name,
            usage=LLMUsage(
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
            ),
        )

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[LLMToolDefinition]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        """Generate one response with explicit timeout and bounded transient retries."""
        contents, system_instruction = self._build_contents(messages)
        if not contents:
            raise AIInvalidOutputError("Cannot call the AI provider without messages.")
        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            tools=self._build_tools(tools),
            temperature=0.1,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            http_options=types.HttpOptions(timeout=int(timeout_seconds * 1000)),
        )

        attempt = 0
        while True:
            started_at = time.monotonic()
            try:
                response = self._client.models.generate_content(
                    model=self._model,
                    contents=contents,
                    config=config,
                )
                latency_ms = int((time.monotonic() - started_at) * 1000)
                parsed = self._parse_response(response, self._model)
                logger.info(
                    "LLM request completed",
                    extra={
                        "extra_fields": {
                            "model": parsed.model,
                            "prompt_version": "phase3-v1",
                            "latency_ms": latency_ms,
                            "prompt_tokens": parsed.usage.prompt_tokens,
                            "completion_tokens": parsed.usage.completion_tokens,
                            "total_tokens": parsed.usage.total_tokens,
                            "tool_call_count": len(parsed.tool_calls),
                        }
                    },
                )
                return parsed
            except AIInvalidOutputError:
                raise
            except (genai_errors.APIError, httpx.HTTPError, TimeoutError) as exc:
                status_code = self._status_code(exc)
                retryable = isinstance(exc, (httpx.TimeoutException, TimeoutError)) or (
                    isinstance(exc, genai_errors.APIError)
                    and self._is_retryable_status(status_code)
                )
                if retryable and attempt < self._max_retries:
                    delay = self._retry_backoff_seconds * (2**attempt)
                    attempt += 1
                    if delay > 0:
                        self._sleep(delay)
                    continue
                if status_code == 429:
                    raise AIRateLimitedError() from exc
                # Capture Gemini SDK error details for logging (sanitized, no API keys/credentials)
                error_message = None
                if hasattr(exc, 'message') and exc.message:
                    error_message = exc.message
                elif hasattr(exc, 'error') and exc.error:
                    error_dict = exc.error
                    if isinstance(error_dict, dict):
                        # Sanitize: only take safe fields, never raw dataset contents
                        error_message = error_dict.get('message') or error_dict.get('details')
                sanitized_extra = {
                    k: v for k, v in {
                        "model": self._model,
                        "status_code": status_code,
                        "error_type": type(exc).__name__,
                    }.items() if k in _SANITIZED_ERROR_FIELDS}
                if error_message:
                    # Truncate and sanitize error detail - never log raw dataset contents
                    sanitized_extra["error_detail"] = error_message[:200] if error_message else None
                logger.warning(
                    "LLM provider request failed",
                    extra={"extra_fields": sanitized_extra},
                )
                raise AIProviderError() from exc
            except Exception as exc:
                logger.warning(
                    "LLM provider request failed unexpectedly",
                    extra={"extra_fields": {
                        "model": self._model,
                    }},
                )
                raise AIProviderError() from exc
