# Feature Status

> **Governance Rule:** Every major feature must update this file before completion per [AGENTS.md](../../AGENTS.md#12-documentation-maintenance-rules-governance). Never mark a feature as `Verified` unless automated tests have been run and observed passing.

**Last Updated:** 2026-12-18 (Gemini Copilot)

## Status Legend

- `Not Started` — Planned, no implementation exists yet.
- `In Progress` — Partial implementation exists; not yet complete or verified.
- `Implemented (Unverified)` — Code exists, automated verification incomplete.
- `Verified` — Implemented, documented, and passing automated tests.

## Capability Matrix

| Area | Feature | Status | Notes / Verification |
| :--- | :--- | :--- | :--- |
| **Repo & Governance** | Agent instructions, adapters, docs & workflows | `Verified` | Documentation & link validation completed during Phase 0 bootstrap. |
| **Platform** | Backend FastAPI scaffold (`/api/v1/health`, `/health`, `/ready`, SQLite init, structured errors & logging) | `Verified` | `backend/.venv/bin/pytest` (11 passed), `ruff` passed, `mypy` (28 files) passed. |
| **Platform** | Frontend React + Vite + TS + Tailwind + Recharts scaffold & API health status | `Verified` | `npm test` (2 files, 4 tests passed), `npm run typecheck`, `npm run build` passed. |
| **Platform** | Verification & dev scripts (`scripts/verify.sh`, `scripts/dev.sh`) | `Verified` | `./scripts/verify.sh` executed and passed end-to-end. |
| **Platform** | Docker & Docker Compose setup (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`) | `Implemented (Unverified)` | Container manifests created; `docker compose up --build` not yet executed. |
| **Datasets** | Dataset upload & safe storage (FR-01) — CSV only | `Verified` | `tests/integration/test_datasets.py` (type/size/empty/header-only/path-traversal, independent multi-file uploads). Parquet not supported. |
| **Datasets** | Multi-file upload UI (picker + drag-and-drop, per-file progress, failed/succeeded lists, retry) | `Verified` | `frontend/tests/upload.test.tsx`. One request per file; failures never discard successes. |
| **Datasets** | Schema profiling & preview (FR-02) | `Verified` | Column dtype/kind/nulls/unique/min/max/mean + 20 sample rows; Datasets page profile panel. |
| **Datasets** | Dataset list & deletion (FR-03) | `Verified` | Delete with confirmation; removes dataset from session selections (`test_deleting_dataset_removes_it_from_session`). |
| **Datasets** | Multi-dataset selection (select/deselect/all/clear, active dataset) synced to session | `Verified` | `frontend/tests/datasetSelection.test.tsx`, `backend/tests/integration/test_sessions.py`; [ADR-0006](../decisions/0006-frontend-routing-and-workspace-state.md). |
| **Data Quality** | Missing values, duplicates, unique counts, constant/empty columns, 1.5×IQR outliers | `Verified` | `test_quality_report_counts_missing_duplicates_and_outliers`, `frontend/tests/quality.test.tsx`. |
| **Charts** | Computed charts (bar/line/pie/scatter/histogram, ratio e.g. ROAS) + suggestions | `Verified` | `backend/tests/integration/test_charts.py` (values checked against fixture math), `frontend/tests/charts.test.tsx`. |
| **Charts** | Charts & Analytics page (suggestions per selected dataset, builder, pin, expand, CSV export) | `Verified` | Pinned chart specs persist per session in `localStorage`; data always recomputed by the backend. |
| **Copilot & AI** | Persistent analysis sessions (FR-04) | `Verified` | Sessions persist selected/active datasets and conversation history (`analysis_messages`; `GET`/`DELETE /sessions/{id}/messages`). |
| **Copilot & AI** | Multi-dataset query context & session authorization | `Verified` | `test_query_passes_all_selected_datasets_to_provider`, `test_query_subset_and_unauthorized_dataset` (fake provider); `frontend/tests/copilot.test.tsx`. |
| **Copilot & AI** | Gemini NL-to-SQL adapter (FR-05) | `Verified` | `GeminiProvider` + bounded tool-calling orchestrator. Automated tests use a fake SDK client / scripted model. Live check 2026-12-18 (synthetic orders + spend CSVs): cross-dataset ROAS, monthly follow-up, chart and saved history all correct. |
| **Copilot & AI** | Read-only DuckDB SQL validator & runner (FR-06) | `Verified` | `test_sql_safety.py` (DDL/DML/COPY/ATTACH/PRAGMA/multi-statement/table functions/getenv/unknown or qualified tables rejected); sandbox disables external access and locks config; timeout via interrupt. |
| **Copilot & AI** | Results table & chart rendering (FR-07) | `Verified` | Copilot shows answer, collapsible SQL, result table and inline chart with pin-to-dashboard (`frontend/tests/copilot.test.tsx`). |
| **Copilot & AI** | Direct SQL editing & re-run (FR-08) | `Not Started` | Planned in Phase 3. |
| **Export** | Query result CSV/JSON export (FR-09) | `In Progress` | Chart data CSV export implemented (client-side, formula-injection safe); query result export pending. |
| **UI** | Six-page routed workspace (Overview, AI Copilot, Datasets, Charts & Analytics, Data Quality, Settings) | `Verified` | `frontend/tests/navigation.test.tsx` (every route deep-linked, active nav, navigation keeps selection, 404). Not visually verified in a real browser. |
