# Testing Strategy

> **Status:** Implemented and passing for Phases 1–3 offline suites (backend `133 passed`, `ruff` passed, `mypy` 52 files; frontend 5 files/26 tests, typecheck, build). Live Gemini and Docker Compose runtime remain unverified. Follows [AGENTS.md](../../AGENTS.md#7-testing-requirements), [backend/AGENTS.md](../../backend/AGENTS.md#8-pytest-standards), and [frontend/AGENTS.md](../../frontend/AGENTS.md#7-vitest-standards).

---

## 1. Guiding Principles

1. **Offline & Deterministic by Default:** Standard `pytest` and `vitest` runs must never require live network access or spend Google Gemini API quota.
2. **Real Engines Where Cheap, Fakes at External Boundaries:** Test against real ephemeral SQLite (`tmp_path`) and real DuckDB instances; fake/mock only the `LLMProvider` boundary (`FakeLLMProvider`) and HTTP client in frontend unit tests.
3. **Honest Verification:** Never mark a feature `Verified` in [docs/project/feature-status.md](../project/feature-status.md) unless tests ran and passed after the final edit.

---

## 2. Backend Unit Testing (`backend/tests/unit/`, Pytest)

Focuses on fast, pure logic and security invariants:
- **SQL Safety Validator (Implemented):** Positive tests (`SELECT`, `WITH`, aggregations, `ORDER BY`, `LIMIT`) and adversarial negative tests (`DROP`, `DELETE`, `COPY`, `ATTACH`, `INSTALL`, `read_csv('/etc/passwd')`, stacked `;` statements, SQL comments hiding DDL, unknown table names, unauthorized relations, forbidden functions, raw placeholders).
- **Tool Registry & Analytics (Implemented):** Schema validation (`extra="forbid"`), authorized dataset resolution, `get_sample_rows` limit cap (`<= 20`), structured aggregation/comparison/anomaly/chart generation, and unknown/invalid tool argument error results. The implemented chart tool is `generate_chart_data` (not legacy `recommend_chart`).
- **Agent Orchestrator (Implemented):** Uses `FakeLLMProvider` scripted sequences to test normal multi-step tool flow, tool error feedback/SQL correction, `MAX_AGENT_STEPS`/`MAX_TOOL_CALLS` termination, bounded tool arguments/results, missing tool-call IDs, and provider retry/error mapping (`429`/`5xx`/timeouts/malformed output).
- **Gemini Adapter (Implemented, Mocked SDK):** Tests message conversion, function-call parsing, validation errors, timeout/retry behavior, model/usage extraction, and missing-key `ProviderNotConfiguredError` without network calls.
- **Pandas/DuckDB Profiler (Implemented Phase 2, CSV-only):** Empty CSV, malformed encoding/structure, delimiter detection, mixed/semantic types, null/unique/duplicate counts, numeric/categorical stats, date-like detection, row/column limits, and DuckDB materialization/cleanup. Parquet ingestion is deferred with its tests.

---

## 3. Backend Integration Testing (`backend/tests/integration/`, Pytest)

Tests end-to-end FastAPI behavior via `TestClient` / `httpx.AsyncClient` using `tmp_path` for SQLite DB, `UPLOAD_DIR`, and `DUCKDB_DIR`, plus FastAPI dependency override for `FakeLLMProvider`:
- **Operational Probes:** `/health` returns `200`; `/ready` checks SQLite/DuckDB/storage readiness.
- **Dataset Lifecycle (Implemented Phase 2):** Upload CSV -> inspect schema/profile -> list with pagination -> delete -> assert `404` on subsequent GET and verify uploaded file & DuckDB table are removed. Dataset detail does not expose sample rows; `GET /datasets/{id}/sample` is covered separately in `test_analytics_api.py`.
- **Session & Copilot Flow (Implemented, Mocked AI):** Create/update/list/delete sessions -> submit NL question with overridden `FakeLLMProvider` -> verify `analysis_sessions`/`chat_messages` persistence with tool calls/results/table/chart artifacts -> verify DuckDB result rows and truncation flag (`MAX_QUERY_ROWS`) -> run direct `/sql` endpoint scoped to authorized session datasets -> verify standard error envelopes on invalid/unsafe SQL, session errors, and missing `GEMINI_API_KEY` (`501 AI_PROVIDER_NOT_CONFIGURED`). A separate `query_executions` audit table is not implemented yet.
- **Dataset Analytics Helpers (Implemented):** `/schema`, `/profile`, and `/analyze` success/error paths with real ephemeral DuckDB storage.

---

## 4. Frontend Testing (`frontend/`, Vitest + React Testing Library)

Co-located `*.test.tsx` / `*.test.ts` files and integration flows under `frontend/tests/` mocking `src/api/` (or using MSW):
- **API Client (`client.ts`, `sessions.ts`) (Implemented):** Verifies `ApiClientError` normalization from backend error envelopes, `AbortSignal` cancellation, `VITE_API_BASE_URL` usage, FormData uploads without forced JSON content type, `204 No Content` handling, and session/message/SQL endpoint wrapper paths/methods/bodies.
- **Component & Feature States (Implemented):** Every data-driven view tests all four mandatory states:
  1. *Loading:* Spinner/skeleton visible and submit button disabled during pending upload/query.
  2. *Empty:* Actionable guidance shown when dataset list or query result rows are empty.
  3. *Error:* Structured error message displayed with input preserved and retry option.
  4. *Success & Truncation:* Tabular results, SQL preview, chart render, and explicit truncation banner when `truncated: true`.
- **XSS / Safe Rendering (Implemented by plain-text rendering):** LLM answers and dataset cells render as escaped React text nodes; `dangerouslySetInnerHTML` is not used.
- **Workspace Flows (Implemented):** `AnalysisWorkspace.test.tsx` covers session create/switch/delete/context update, starter prompts, persisted artifacts (tool/table/chart/SQL prefill), send pending/success/missing-provider error with retry, SQL runner loading/success/truncation/error, and session list error retry.
- **Known Test Notes:** Recharts `ResponsiveContainer` emits harmless stderr width/height warnings in jsdom because `tests/setup.ts` provides a no-callback `ResizeObserver`; tests pass. Update this if chart tests are refactored to mock dimensions.

---

## 5. End-to-End & Container Verification (Phase 1 / Phase 4)

Once `docker-compose.yml` and application scaffolding exist:
- **Container Smoke Test:** `docker compose up --build -d`, verify `/health` and `/ready` return `200`, and verify frontend container serves assets cleanly.
- **Full-Stack E2E Smoke (Optional/Gated):** Upload sample CSV -> create session -> execute direct SQL and mocked/gated NL query -> verify UI rendering and persistence across container restarts.

---

## Related Documents

- [Security Specification](security.md) | [API Contracts](../api/api-contracts.md)
- [backend/AGENTS.md](../../backend/AGENTS.md#8-pytest-standards)
- [frontend/AGENTS.md](../../frontend/AGENTS.md#7-vitest-standards)
- [.agent/workflows/release-check.md](../../.agent/workflows/release-check.md)
