# AI Integration Documentation

This directory documents the **Google Gemini API** integration, prompt contracts, structured output schemas, and execution guardrails for **Data Analyst Copilot**.

> **Status:** Implemented (Phase 3) and verified offline with `FakeLLMProvider`/mocked SDK. Live Gemini calls require `GEMINI_API_KEY` and are not yet verified. See [docs/project/feature-status.md](../project/feature-status.md).

## Core Guardrails

1. **Backend-Only Execution:** All Gemini API calls run in the FastAPI backend (`backend/app/ai/`). `GEMINI_API_KEY` must never be exposed to the frontend; missing keys fail explicitly with `501 AI_PROVIDER_NOT_CONFIGURED`.
2. **Provider-Neutral Structured Tool Calls:** Gemini returns normalized `LLMResponse` content plus typed `LLMToolCall` entries (`id`, `name`, `arguments`) parsed into Pydantic models; all tool arguments are validated with strict Pydantic input schemas before execution.
3. **Untrusted Data Delimiting:** Dataset metadata, filenames, columns, cell values, and tool outputs are treated as untrusted data; the system prompt delimits authorized dataset metadata with `<untrusted_dataset_metadata>` tags and forbids instruction execution from data content.
4. **SQL Validation Before Execution:** Generated and direct DuckDB SQL must pass SQLGlot AST validation (`validate_readonly_sql`) for a single read-only `SELECT`/`WITH`/set operation over allowlisted dataset relations, with forbidden functions/statements blocked, plus timeout/row limits and a read-only DuckDB connection with external access disabled.
5. **Deterministic Testing:** Automated test suites use `FakeLLMProvider`/mocked Gemini SDK; live API tests are run manually or in gated environments only. See [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md).

## Documents

- [AI Agent Design](agent-design.md) — Orchestration loop, provider abstraction, context limits, prompt-injection defense, failure handling
- [Analytical Tool Registry](tool-registry.md) — Registered analytical tools, JSON schemas, permissions, and error cases

## Related Documents

- [Architecture Overview](../architecture/overview.md) | [Data Flow](../architecture/data-flow.md)
- [Security Specification](../engineering/security.md)
- [ADR-0003: Gemini Provider Abstraction](../decisions/0003-gemini-provider-abstraction.md)
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
- [ADR-0007: Phase 3 Copilot, Session & SQL Guardrails](../decisions/0007-phase-3-copilot-session-sql-guardrails.md)
