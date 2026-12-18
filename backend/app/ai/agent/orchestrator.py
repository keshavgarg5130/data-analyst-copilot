"""Bounded tool-calling loop: model plans, server executes allowlisted tools, model answers."""

import logging
import time
from dataclasses import dataclass, field
from typing import Optional

from app.ai.agent.prompts import PROMPT_VERSION, SYSTEM_PROMPT
from app.ai.providers.base import LLMMessage, LLMProvider, LLMUsage
from app.ai.tools.registry import ToolOutcome, ToolRegistry
from app.core.config import Settings
from app.core.exceptions import AIInvalidOutputError, AIStepLimitExceededError

logger = logging.getLogger(__name__)


@dataclass
class CopilotResult:
    answer: str
    model: str
    steps: int
    outcome: ToolOutcome
    usage: LLMUsage = field(default_factory=LLMUsage)


class CopilotOrchestrator:
    """Runs at most ``max_agent_steps`` model turns and ``max_tool_calls`` tool executions."""

    def __init__(self, provider: LLMProvider, tools: ToolRegistry, settings: Settings) -> None:
        self._provider = provider
        self._tools = tools
        self._settings = settings

    def run(
        self, question: str, context_block: str, history: Optional[list[LLMMessage]] = None
    ) -> CopilotResult:
        messages: list[LLMMessage] = [
            LLMMessage(role="system", content=SYSTEM_PROMPT),
            LLMMessage(role="user", content=context_block),
            *(history or []),
            LLMMessage(role="user", content=question),
        ]
        usage = LLMUsage()
        tool_calls = 0
        started = time.monotonic()
        model = ""
        for step in range(1, self._settings.max_agent_steps + 1):
            # Last step: withhold tools so the model must answer from what it has observed.
            final_step = step == self._settings.max_agent_steps
            response = self._provider.generate(
                messages,
                tools=None if final_step else self._tools.specs,
                timeout_seconds=self._settings.llm_timeout_seconds,
            )
            model = response.model
            usage.prompt_tokens += response.usage.prompt_tokens
            usage.completion_tokens += response.usage.completion_tokens
            usage.total_tokens += response.usage.total_tokens

            if not response.tool_calls:
                answer = (response.content or "").strip()
                if not answer:
                    raise AIInvalidOutputError("The AI provider returned an empty answer.")
                logger.info(
                    "Copilot answered",
                    extra={"extra_fields": {
                        "prompt_version": PROMPT_VERSION, "model": model, "steps": step,
                        "tool_calls": self._tools.outcome.calls,
                        "total_tokens": usage.total_tokens,
                        "latency_ms": int((time.monotonic() - started) * 1000),
                    }},
                )
                return CopilotResult(answer, model, step, self._tools.outcome, usage)

            messages.append(
                LLMMessage(
                    role="assistant",
                    content=response.content or "",
                    tool_calls=response.tool_calls,
                    provider_payload=response.provider_payload,
                )
            )
            for call in response.tool_calls:
                tool_calls += 1
                if tool_calls > self._settings.max_tool_calls:
                    result = '{"error": "Tool call budget exhausted; answer with what you have."}'
                else:
                    result = self._tools.execute(call.name, call.arguments)
                messages.append(
                    LLMMessage(role="tool", name=call.name, tool_call_id=call.id, content=result)
                )
        raise AIStepLimitExceededError(self._settings.max_agent_steps)
