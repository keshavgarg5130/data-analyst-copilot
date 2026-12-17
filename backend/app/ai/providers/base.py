from typing import Any, Literal, Optional, Protocol

from pydantic import BaseModel, Field


class LLMMessage(BaseModel):
    """Provider-agnostic conversation message."""

    role: Literal["system", "user", "assistant", "tool"]
    content: str


class LLMToolCall(BaseModel):
    """Provider-agnostic structured tool invocation request."""

    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class LLMUsage(BaseModel):
    """Token accounting metadata emitted by a provider."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class LLMResponse(BaseModel):
    """Normalized LLM provider response."""

    content: Optional[str] = None
    tool_calls: list[LLMToolCall] = Field(default_factory=list)
    model: str
    usage: LLMUsage = Field(default_factory=LLMUsage)


class LLMProvider(Protocol):
    """Protocol decoupling application orchestration from any specific LLM vendor SDK."""

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[dict[str, Any]]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        """Generate a normalized response or tool-call plan from conversation messages."""
        ...
