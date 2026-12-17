# AI Integration Documentation

This directory documents the **Google Gemini API** integration, prompt contracts, structured output schemas, and execution guardrails for **Data Analyst Copilot**.

> **Status:** Design specification (pre-implementation). See [docs/project/feature-status.md](../project/feature-status.md).

## Core Guardrails

1. **Backend-Only Execution:** All Gemini API calls run in the FastAPI backend (`backend/app/ai/`). `GEMINI_API_KEY` must never be exposed to the frontend.
2. **Structured Output Contract:** Gemini responses are constrained to typed JSON schemas and validated with Pydantic v2 before downstream processing.
3. **Untrusted Data Delimiting:** Dataset filenames, column names, and sample summaries passed as prompt context are treated as untrusted user data to mitigate prompt injection.
4. **SQL Validation Before Execution:** Generated DuckDB queries must pass AST/statement validation (read-only `SELECT` / `WITH` only; no DDL, DML, `COPY`, `ATTACH`, `INSTALL`, `LOAD`, or external file access) and execute with bounded row limits and timeouts.
5. **Deterministic Testing:** Automated test suites mock the Gemini adapter; live API tests are run manually or in gated environments only.

## Planned Documents

- Prompt contract & schema definitions (`prompt-contracts.md` — add when Phase 3 begins)
- SQL validation & safety rules (`sql-guardrails.md` — add when Phase 2/3 begins)
