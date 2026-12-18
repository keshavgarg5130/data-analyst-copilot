# Changelog

All notable changes to **Data Analyst Copilot** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Assessment polish: answer format with direct answer, **Key insights** and **How I got this** (prompt `phase3-v3`), SQL shown in fenced blocks, anomaly explanations; safe Markdown rendering of answers with copy / "Open in SQL runner" for SQL blocks; collapsible "Analysis steps"; Markdown report export per Copilot session; starter questions from the assessment; AI model status in the sidebar; favicon and meta description.
- Graceful tool-budget handling: the Copilot answers from gathered results (with a limitation note) instead of failing with `AI_STEP_LIMIT_EXCEEDED`.
- `sample-data/` with synthetic `sales.csv`, `marketing.csv`, `customers.csv` and their generator.
- README rewritten for reviewers: feature-to-requirement map, Mermaid architecture diagram, quick start, assumptions.
- Multi-page workspace merged on top of Phase 3 ([ADR-0008](docs/decisions/0008-multi-page-workspace-on-phase-3.md)): routed Overview, AI Copilot, Datasets, Charts & Analytics, Data Quality and Settings pages; multi-file CSV upload with progress/retry; workspace dataset selection (cap 10) that seeds new Copilot sessions; suggested/pinned charts and chart builder over the analyze endpoint; data quality report from profile + IQR outliers; `GET /api/v1/system`.
- `GET /api/v1/datasets/{dataset_id}/sample` (limit 1–20, capped by `MAX_PREVIEW_ROWS`) and a sample-rows preview under the dataset profile on the Datasets page.
- "Pin to Charts & Analytics" on Copilot charts: the chart spec (including filters) is rebuilt from the persisted `generate_chart_data` arguments and re-computed by the backend on the Charts page, labelled "From AI Copilot".
- "Use workspace selection" in the Copilot session context: applies the workspace dataset selection to the open session via `PATCH /sessions/{id}`, keeping the conversation.

### Changed
- `.env.example` ships an empty `GEMINI_API_KEY` instead of a placeholder value.

### Fixed
- Copilot analyzed only the first of several selected datasets: the system prompt (`phase3-v2`) now describes every attached dataset (filename, relation, size, columns) and instructs analysis across all of them; Copilot tools return `DATASET_ID_REQUIRED` instead of silently defaulting to the first dataset when several are attached; the Copilot page shows a notice when the open session's datasets differ from the workspace selection.
- Date-grain buckets cast to `DATE` so aggregate/chart results are consistent across DuckDB versions.
- mypy configuration no longer pins `python_version = "3.9"` (installed dependencies use 3.10+ syntax).
- Phase 3 Copilot, sessions, analytics, and SQL guardrails:
  - SQLAlchemy `AnalysisSession` and `ChatMessage` models/repositories/services over SQLite with session CRUD, dataset-context updates, paginated listings, and cascaded message history.
  - Session endpoints: `POST/GET /api/v1/sessions`, `GET/PATCH/DELETE /api/v1/sessions/{session_id}`, `POST /api/v1/sessions/{session_id}/messages`, and `POST /api/v1/sessions/{session_id}/sql`.
  - Google Gemini backend adapter (`google-genai`) with timeout/retry/error mapping, deterministic `FakeLLMProvider`, and explicit `501 AI_PROVIDER_NOT_CONFIGURED` when `GEMINI_API_KEY` is absent.
  - Bounded tool-calling orchestrator (`max_agent_steps`, `max_tool_calls`, bounded history/tool outputs, prompt-injection delimiters, token usage logging) and 8-tool registry (`get_dataset_schema`, `get_dataset_profile`, `get_sample_rows`, `aggregate_data`, `compare_datasets`, `execute_readonly_sql`, `detect_anomalies`, `generate_chart_data`).
  - Read-only DuckDB execution via SQLGlot AST validation (`SELECT`/`WITH`/set operations, relation allowlist, blocked external I/O functions), read-only connection (`enable_external_access=False`, 512MB memory, 2 threads), interrupt-based timeout, `MAX_QUERY_ROWS` truncation, and JSON-safe rows.
  - Dataset analytics endpoints `GET /api/v1/datasets/{id}/schema`, `GET /api/v1/datasets/{id}/profile`, and `POST /api/v1/datasets/{id}/analyze`.
  - Frontend Copilot workspace with `useCopilotSessions`, session sidebar, dataset context multi-select, starter prompts, persisted tool/table/chart artifacts, Recharts renderer, bounded result table, and direct SQL runner prefilled from generated SQL.
  - New backend settings: `MAX_AGENT_STEPS`, `MAX_TOOL_CALLS`, `MAX_TOOL_OUTPUT_CHARS`, `MAX_CONTEXT_MESSAGES`, `MAX_PREVIEW_ROWS`, `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES`, `LLM_RETRY_BACKOFF_SECONDS`; dependencies `google-genai` and `sqlglot`.
  - Backend Pytest (including mocked AI/tools and SQL safety/API tests) and frontend Vitest coverage for sessions, API wrappers, chat, SQL runner, charts, and workspace states.
- Phase 2 CSV dataset workflow:
  - SQLAlchemy `Dataset` model and `DatasetRepository` over SQLite, with Alembic still deferred until schema evolution beyond the initial MVP tables.
  - Safe CSV ingestion (`backend/app/analytics/csv_ingestion.py`): streaming size cap, UTF-8/BOM/CP1252/Latin-1 decoding, delimiter sniffing, structural validation, row/column limits, and UUID filename storage.
  - Pandas schema profiling (`backend/app/analytics/profiler.py`) and DuckDB materialization (`backend/app/analytics/duckdb_store.py`) into `ds_<uuid_hex>` tables.
  - Endpoints: `POST /api/v1/datasets` (201), `GET /api/v1/datasets` (paginated), `GET /api/v1/datasets/{dataset_id}`, `DELETE /api/v1/datasets/{dataset_id}` (204), with `DATASET_NOT_FOUND`, `UNSUPPORTED_MEDIA_TYPE`, `PAYLOAD_TOO_LARGE`, and `INVALID_DATASET_FILE` error envelopes.
  - Frontend dataset workspace (`DatasetSection`, `useDatasets`, `DatasetProfileView`, `api/datasets.ts`, `utils/format.ts`) with upload, list, profile inspection, delete confirmation, and loading/empty/error/retry states.
  - New settings `MAX_DATASET_ROWS` and `MAX_DATASET_COLUMNS`; dependency `python-multipart`.
  - Backend Pytest coverage (unit + integration) and frontend Vitest coverage (dataset section, API client FormData/204 handling, workspace integration).
- Phase 1 application foundation:
  - FastAPI modular monolith under `backend/` (`create_app`, Pydantic `Settings`, structured JSON logging with secret redaction, `X-Request-ID`, global `ErrorEnvelope` handlers, SQLite + SQLAlchemy 2.0 initialization, `/api/v1/health`, `/health`, `/ready`, `LLMProvider` abstraction + factory, and Pytest unit/integration suite).
  - React + Vite + TypeScript + Tailwind CSS + Recharts workspace under `frontend/` (`Header`, `Sidebar`, `WorkspacePage`, `DatasetSection`, `AnalysisWorkspace`, `ChartCard`, centralized `apiRequest`/`ApiClientError`, `useBackendHealth` hook, and Vitest test suite).
  - `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `scripts/dev.sh`, and `scripts/verify.sh`.
- Repository documentation hierarchy (`docs/`), project state trackers (`docs/project/`), and ADR template (`docs/decisions/`).
- Canonical agent instructions (`AGENTS.md`, `backend/AGENTS.md`, `frontend/AGENTS.md`).
- Agent adapters (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/`) and reusable task workflows (`.agent/workflows/`).
- Baseline `.env.example` template and root `README.md`.
