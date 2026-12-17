# 0003: Gemini Provider Abstraction

- **Status:** Accepted (Implemented in Phase 3; offline-verified, live Gemini unverified)
- **Date:** 2026-12-17
- **Deciders:** Project Owner, Architecture Team

## Context

The application uses the **Google Gemini API** for natural-language-to-SQL generation, tool calling, and insight synthesis. Coupling application services directly to Gemini SDK types makes offline testing fragile, ties orchestration to one model SDK version, and complicates switching models or providers later.

## Decision

Wrap all Google Gemini API interactions behind a backend `LLMProvider` protocol in `backend/app/ai/providers/base.py`, with `GeminiProvider` as the production implementation (`backend/app/ai/providers/gemini.py`) and `FakeLLMProvider` for deterministic automated tests. See [AI Agent Design](../ai/agent-design.md) and [Testing Strategy](../engineering/testing-strategy.md).

## Alternatives Considered

- **Direct `google-genai` SDK calls inside services/routers:** Rejected because it leaks vendor types across the codebase and makes offline unit/integration testing brittle.
- **Heavy multi-agent orchestration framework:** Rejected as unnecessary abstraction for a bounded 5-step analytical tool loop.

## Consequences

### Positive
- Automated `pytest` suites run 100% offline, fast, and deterministically using `FakeLLMProvider`.
- Model upgrades, retry/timeout policies, and token-usage logging are centralized in one adapter.
- Enables clean multi-provider or local-LLM fallback in future milestones without rewriting orchestration logic.

### Negative / Trade-offs
- Requires maintaining internal normalized schemas (`LLMResponse`, `LLMToolCall`, `LLMUsage`) alongside Gemini SDK updates.

## Future Reconsideration Conditions

- Gemini introduces specialized multimodal or streaming session APIs that cannot be cleanly expressed through the initial `LLMProvider` protocol, requiring protocol extension.
- Organizational requirements mandate supporting additional model providers (e.g., Vertex AI, Anthropic, or self-hosted open-weight models) in parallel.
