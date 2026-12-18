# AI Integration Documentation

This directory documents the **Google Gemini API** integration, prompt contracts, structured output schemas, and execution guardrails for **Data Analyst Copilot**.

> **Status:** **Implemented (2026-12-18)** in `backend/app/ai/` and `backend/app/analytics/sql_safety.py` / `sql_runner.py`. See [docs/project/feature-status.md](../project/feature-status.md).

## Core Guardrails

1. **Backend-Only Execution:** All Gemini API calls run in the FastAPI backend (`backend/app/ai/`). `GEMINI_API_KEY` must never be exposed to the frontend.
2. **Structured Output Contract:** Gemini responses are constrained to typed JSON schemas and validated with Pydantic v2 before downstream processing.
3. **Untrusted Data Delimiting:** Dataset filenames, column names, and sample summaries passed as prompt context are treated as untrusted user data to mitigate prompt injection.
4. **SQL Validation Before Execution:** Generated DuckDB queries must pass AST/statement validation (read-only `SELECT` / `WITH` only; no DDL, DML, `COPY`, `ATTACH`, `INSTALL`, `LOAD`, or external file access) and execute with bounded row limits and timeouts.
5. **Deterministic Testing:** Automated test suites mock the Gemini adapter; live API tests are run manually or in gated environments only.

## Documents

- [AI Agent Design](agent-design.md) — Orchestration loop, provider abstraction, context limits, prompt-injection defense, failure handling
- [Analytical Tool Registry](tool-registry.md) — Registered analytical tools, JSON schemas, permissions, and error cases

## Related Documents

- [Architecture Overview](../architecture/overview.md) | [Data Flow](../architecture/data-flow.md)
- [Security Specification](../engineering/security.md)
- [ADR-0003: Gemini Provider Abstraction](../decisions/0003-gemini-provider-abstraction.md)
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
