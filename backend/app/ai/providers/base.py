from typing import Any, Literal, Optional, Protocol

from pydantic import BaseModel, Field


class LLMToolCall(BaseModel):
    """Provider-agnostic structured tool invocation request."""

    id: str
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)

    # Provider-specific metadata needed to continue a tool-calling turn.
    provider_metadata: dict[str, Any] = Field(default_factory=dict)


class LLMToolDefinition(BaseModel):
    """Provider-agnostic tool declaration sent to the model."""

    name: str
    description: str
    parameters: dict[str, Any] = Field(default_factory=dict)


class LLMMessage(BaseModel):
    """Provider-agnostic conversation message including tool turns."""

    role: Literal["system", "user", "assistant", "tool"]
    content: str = ""
    tool_calls: list[LLMToolCall] = Field(default_factory=list)
    tool_call_id: Optional[str] = None
    tool_name: Optional[str] = None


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
        tools: Optional[list[LLMToolDefinition]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        """Generate a normalized response or tool-call plan from conversation messages."""
        ...
