# Testing Strategy

> **Status:** Approved Testing Standard (Pre-Implementation). Follows [AGENTS.md](../../AGENTS.md#7-testing-requirements), [backend/AGENTS.md](../../backend/AGENTS.md#8-pytest-standards), and [frontend/AGENTS.md](../../frontend/AGENTS.md#7-vitest-standards).

---

## 1. Guiding Principles

1. **Offline & Deterministic by Default:** Standard `pytest` and `vitest` runs must never require live network access or spend Google Gemini API quota.
2. **Real Engines Where Cheap, Fakes at External Boundaries:** Test against real ephemeral SQLite (`tmp_path`) and real DuckDB instances; fake/mock only the `LLMProvider` boundary (`FakeLLMProvider`) and HTTP client in frontend unit tests.
3. **Honest Verification:** Never mark a feature `Verified` in [docs/project/feature-status.md](../project/feature-status.md) unless tests ran and passed after the final edit.

---

## 2. Backend Unit Testing (`backend/tests/unit/`, Pytest)

Focuses on fast, pure logic and security invariants:
- **SQL Safety Validator:** Positive tests (`SELECT`, `WITH`, aggregations, `ORDER BY`, `LIMIT`) and adversarial negative tests (`DROP`, `DELETE`, `COPY`, `ATTACH`, `INSTALL`, `read_csv('/etc/passwd')`, stacked `;` statements, SQL comments hiding DDL, unknown table names).
- **Tool Registry:** Schema validation (`extra="forbid"`), `sample_rows` limit cap (`<= 20`), `recommend_chart` field verification against query result columns, and unknown tool rejection.
- **Agent Orchestrator:** Uses `FakeLLMProvider` scripted sequences to test normal multi-step tool flow, 1-shot SQL error self-correction, `MAX_AGENT_STEPS` termination, and `429`/`5xx` provider error handling.
- **Pandas/DuckDB Profiler:** Empty CSV, malformed encoding, mixed types, null counts, and Parquet ingestion.
- **Upload Security:** Extension/MIME rejection, size limit enforcement, UUID storage naming, and path-traversal filename neutralization (`../../etc/passwd`).

---

## 3. Backend Integration Testing (`backend/tests/integration/`, Pytest)

Tests end-to-end FastAPI behavior via `TestClient` / `httpx.AsyncClient` using `tmp_path` for SQLite DB, `UPLOAD_DIR`, and `DUCKDB_DIR`, plus FastAPI dependency override for `FakeLLMProvider`:
- **Operational Probes:** `/health` returns `200`; `/ready` checks SQLite/DuckDB/storage readiness.
- **Dataset Lifecycle:** Upload CSV -> inspect profile & sample rows -> list with pagination -> delete -> assert `404` on subsequent GET and verify uploaded file & DuckDB relation are removed.
- **Session & Copilot Flow:** Create session -> submit NL question -> verify `QueryExecution` persisted in SQLite -> verify DuckDB result rows, truncation flag (`MAX_QUERY_ROWS`), and `chart_spec` -> run manual SQL endpoint -> verify `error` envelope shape on invalid SQL.

---

## 4. Frontend Testing (`frontend/`, Vitest + React Testing Library)

Co-located `*.test.tsx` / `*.test.ts` files and integration flows under `frontend/tests/` mocking `src/api/` (or using MSW):
- **API Client (`client.ts`):** Verifies `ApiClientError` normalization from backend error envelopes, `AbortSignal` cancellation, and `VITE_API_BASE_URL` usage.
- **Component & Feature States:** Every data-driven view tests all four mandatory states:
  1. *Loading:* Spinner/skeleton visible and submit button disabled during pending upload/query.
  2. *Empty:* Actionable guidance shown when dataset list or query result rows are empty.
  3. *Error:* Structured error message displayed with input preserved and retry option.
  4. *Success & Truncation:* Tabular results, SQL preview, chart render, and explicit truncation banner when `truncated: true`.
- **XSS / Safe Rendering:** Verify dataset cells or mocked LLM strings containing `<script>` or HTML tags render safely as escaped text.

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
