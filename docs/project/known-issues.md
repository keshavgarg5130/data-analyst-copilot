# Known Issues & Limitations

> **Governance Rule:** Update this file whenever a notable bug is discovered or fixed, or when a known architectural limitation affects users or contributors.

## Active Issues

- **AI-written SQL can still be wrong:** answers are computed from real query results, but the model chooses the query. The first live check joined tables at different grains and double-counted spend; prompt `copilot-v2` now requires aggregating each table before joining, which fixed it. Users should review the shown SQL for important numbers. Without a real `GEMINI_API_KEY` the Copilot returns `501 AI_PROVIDER_NOT_CONFIGURED`.
- **Data sent to Google:** when the Copilot is used, dataset names, column names/types, row counts, up to `MAX_PREVIEW_ROWS` query/sample rows per tool call and the conversation are sent to the Gemini API.
- **Copilot requests are synchronous:** a question can take several model turns (up to `MAX_AGENT_STEPS` × `LLM_TIMEOUT_SECONDS`, plus retries); there is no streaming or cancel yet.
- **Pinned charts are browser-local** (`localStorage` per session); conversation history is stored server-side. Failed turns are not saved.
- **No authentication:** session-level dataset authorization means “selected in this session”. Datasets are visible to anyone who can reach the API (local single-user model). See [ADR-0006](../decisions/0006-frontend-routing-and-workspace-state.md).
- **CSV only:** Parquet uploads are not supported yet.
- **UI not visually verified in a browser by automated checks:** behavior is covered by Vitest/RTL tests; no screenshot or E2E browser tests exist.
- **Frontend bundle:** Recharts is split into its own chunk (`charts`) but is still loaded eagerly.

## Known Architectural / Environment Constraints (Design Baseline)

- **Single-Node SQLite Concurrency:** SQLite is suited for local and single-instance deployments; high-concurrency multi-worker writes will require WAL mode tuning or migrating metadata persistence in a future milestone (to be captured in an ADR if changed).
- **In-Memory / Local File Analytical Scope:** DuckDB queries run against locally staged dataset files with enforced row and timeout caps; datasets larger than configured memory/timeout bounds require future chunked/async execution support.

## Resolved Issues

- **2026-12-18 — `mypy` failed on Python ≥ 3.10 environments:** `backend/pyproject.toml` pinned `python_version = "3.9"`, so mypy could not parse installed `pydantic` (uses `match`). The pin was removed; Python 3.9 syntax compatibility remains enforced by ruff `target-version = "py39"`.
- **2026-12-18 — Concurrent uploads could drop selections:** when several uploads finished in the same tick, the auto-selection validated against a stale dataset list and dropped earlier uploads. Fixed with a synchronously updated known-IDs ref in `WorkspaceContext`; covered by `tests/upload.test.tsx`.
- **2026-12-18 — Code-review fixes (pre-merge)** (regression tests: `backend/tests/integration/test_review_regressions.py`, `frontend/tests/reviewRegressions.test.tsx`):
  - Selection saves could be applied out of order on the server, causing `403 DATASET_NOT_IN_SESSION` for datasets shown as selected. Saves are now serialized (latest wins) and the Copilot waits for the save before asking.
  - Selecting more than 50 datasets broke syncing; the client now caps the selection at 50 with a notice.
  - `TIME` (time-of-day) columns were treated as dates, breaking line charts and hiding trend/ROAS suggestions; they are now `text`.
  - Builder line charts showed only the oldest 20 periods; time series now keep the most recent buckets (builder sends `limit` 240).
  - Line charts over non-date x were ordered by value; now ordered by x.
  - StrictMode created two sessions on first load; initialization is guarded.
  - Common CSV MIME types (`text/x-csv`, `application/x-csv`, `text/comma-separated-values`) were rejected with 415.
  - Upload files were orphaned if the metadata commit failed; they are now removed.
