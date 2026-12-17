from typing import Optional

from app.ai.providers.base import (
    LLMMessage,
    LLMResponse,
    LLMToolDefinition,
)


class FakeLLMProvider:
    """Scripted in-memory provider for deterministic orchestration tests."""

    def __init__(self, responses: Optional[list[LLMResponse]] = None) -> None:
        self._responses = list(responses or [])
        self.calls: list[dict[str, object]] = []

    def enqueue(self, response: LLMResponse) -> None:
        """Append a scripted response to the queue."""
        self._responses.append(response)

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[LLMToolDefinition]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        """Return the next scripted response while recording the request context."""
        self.calls.append(
            {
                "messages": list(messages),
                "tools": list(tools or []),
                "timeout_seconds": timeout_seconds,
            }
        )
        if not self._responses:
            raise AssertionError("FakeLLMProvider received an unexpected generate call.")
        return self._responses.pop(0)
