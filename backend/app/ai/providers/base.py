from typing import Any, Literal, Optional, Protocol

from pydantic import BaseModel, ConfigDict, Field


class LLMToolCall(BaseModel):
    """Provider-agnostic structured tool invocation request."""

    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    id: Optional[str] = None


class LLMMessage(BaseModel):
    """Provider-agnostic conversation message.

    - ``assistant`` messages may carry ``tool_calls`` and an opaque ``provider_payload``
      (the provider's native content, replayed verbatim so provider-specific metadata such
      as Gemini thought signatures survive multi-turn tool use).
    - ``tool`` messages carry the result of one tool call in ``content`` plus ``name``.
    """

    model_config = ConfigDict(arbitrary_types_allowed=True)

    role: Literal["system", "user", "assistant", "tool"]
    content: str = ""
    name: Optional[str] = None
    tool_call_id: Optional[str] = None
    tool_calls: list[LLMToolCall] = Field(default_factory=list)
    provider_payload: Optional[Any] = Field(default=None, exclude=True)


class LLMToolSpec(BaseModel):
    """Tool declaration exposed to the model (JSON-schema parameters)."""

    name: str
    description: str
    parameters: dict[str, Any]


class LLMUsage(BaseModel):
    """Token accounting metadata emitted by a provider."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class LLMResponse(BaseModel):
    """Normalized LLM provider response."""

    model_config = ConfigDict(arbitrary_types_allowed=True)

    content: Optional[str] = None
    tool_calls: list[LLMToolCall] = Field(default_factory=list)
    model: str
    usage: LLMUsage = Field(default_factory=LLMUsage)
    provider_payload: Optional[Any] = Field(default=None, exclude=True)


class LLMProvider(Protocol):
    """Protocol decoupling application orchestration from any specific LLM vendor SDK."""

    def generate(
        self,
        messages: list[LLMMessage],
        tools: Optional[list[LLMToolSpec]] = None,
        timeout_seconds: int = 30,
    ) -> LLMResponse:
        """Generate a normalized response or tool-call plan from conversation messages."""
        ...
