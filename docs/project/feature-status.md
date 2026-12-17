# Feature Status

> **Governance Rule:** Every major feature must update this file before completion per [AGENTS.md](../../AGENTS.md#12-documentation-maintenance-rules-governance). Never mark a feature as `Verified` unless automated tests have been run and observed passing.

**Last Updated:** 2026-12-18

## Status Legend

- `Not Started` — Planned, no implementation exists yet.
- `In Progress` — Partial implementation exists; not yet complete or verified.
- `Implemented (Unverified)` — Code exists, automated verification incomplete.
- `Verified` — Implemented, documented, and passing automated tests.

## Capability Matrix

| Area | Feature | Status | Notes / Verification |
| :--- | :--- | :--- | :--- |
| **Repo & Governance** | Agent instructions, adapters, docs & workflows | `Verified` | Documentation & link validation completed during Phase 0 bootstrap. |
| **Platform** | Backend FastAPI scaffold (`/api/v1/health`, `/health`, `/ready`, SQLite init, structured errors & logging) | `Verified` | Phase 1 baseline plus Phase 3 APIs. Current backend suite: `133 passed`, `ruff` passed, `mypy` passed (`52 source files`); see [agent-handoff.md](agent-handoff.md). |
| **Platform** | Frontend React + Vite + TS + Tailwind + Recharts scaffold & API health status | `Verified` | Phase 1 baseline plus Phase 3 Copilot workspace. Current suite: `npm test` (5 files, 26 tests passed), `npm run typecheck`, `npm run build` passed; see [agent-handoff.md](agent-handoff.md). |
| **Platform** | Verification & dev scripts (`scripts/verify.sh`, `scripts/dev.sh`) | `Verified` | `./scripts/verify.sh` executed after final code state and passed end-to-end; temp-environment backend API smoke passed. |
| **Platform** | Docker & Docker Compose setup (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`) | `Implemented (Unverified)` | Container manifests created; `docker compose up --build` not yet executed. |
| **Datasets** | Dataset upload & safe storage (FR-01) | `Verified` | Phase 2 CSV-only (`POST /api/v1/datasets`); extension/byte/row/column validation, UUID storage filenames, path-traversal sanitization, cleanup on failure. Parquet deferred ([ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)). |
| **Datasets** | Schema profiling & preview (FR-02) | `Verified` | Profiling returns inferred schema, missing/unique/duplicate stats, numeric and top-value categorical summaries, and date-like detection. Dataset sample-row preview UI is deferred; bounded `get_sample_rows` and analytics schema/profile endpoints exist for Copilot/tool use. |
| **Datasets** | Dataset list & deletion (FR-03) | `Verified` | Phase 2 paginated list, detail lookup, and delete (SQLite row + stored file + DuckDB table cleanup); frontend uploader/list/profile/delete UI with loading, empty, error, and retry states. Delete/session context cleanup limitations are documented in [known-issues.md](known-issues.md). |
| **Copilot & AI** | Persistent analysis sessions (FR-04) | `Verified` | Phase 3 SQLite `analysis_sessions`/`chat_messages` plus CRUD/message routes and session sidebar/context UI; offline tests with mocked provider. |
| **Copilot & AI** | Gemini NL-to-SQL adapter (FR-05) | `Verified` | Phase 3 `GeminiProvider` (`google-genai`) with timeout/retry/error mapping, `FakeLLMProvider` tests, and bounded 8-tool orchestrator. Automatic function calling disabled to prevent SDK/interference with manual orchestration; live Gemini calls require `GEMINI_API_KEY`. Provider errors are sanitized and logged without API keys or credentials. Regression tests cover complete tool-calling cycle. |
| **Copilot & AI** | Read-only DuckDB SQL validator & runner (FR-06) | `Verified` | Phase 3 SQLGlot AST validation, relation allowlist, read-only DuckDB connection with external access disabled, timeout interruption, and `MAX_QUERY_ROWS` truncation; covered by backend tests. |
| **Copilot & AI** | Results table & chart rendering (FR-07) | `Verified` | Phase 3 persisted assistant artifacts (`tool_calls`, `tool_results`, `table_data`, `chart_data`, notes) rendered as tool activity chips, bounded result table, and Recharts bar/line/pie/scatter/histogram charts. |
| **Copilot & AI** | Direct SQL editing & re-run (FR-08) | `Verified` | Phase 3 `POST /api/v1/sessions/{session_id}/sql` and SQL runner prefilled from latest generated tool-call SQL; authorized session dataset scope enforced. Execution audit history is not separately persisted yet. |
| **Export** | Query result CSV/JSON export (FR-09) | `Not Started` | Planned in Phase 4 / Backlog. |
