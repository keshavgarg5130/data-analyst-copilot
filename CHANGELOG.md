# Changelog

All notable changes to **Data Analyst Copilot** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Gemini-powered Copilot: `GeminiProvider` (`google-genai`, manual function calling, timeouts, retries on 429/5xx), bounded orchestrator (`MAX_AGENT_STEPS`, `MAX_TOOL_CALLS`), tool registry (`get_dataset_schema`, `profile_column`, `sample_rows`, `run_readonly_sql`, `create_chart`) scoped to the session's selected datasets, cross-dataset SQL joins.
- Read-only SQL safety: parser-level single-SELECT validation, table allowlist, table-function and denied-function blocking; sandboxed DuckDB with external access disabled and config locked; row cap and timeout.
- Server-side conversation history (`analysis_messages`; `GET`/`DELETE /api/v1/sessions/{id}/messages`); follow-up questions include recent turns and prior SQL.
- Copilot UI shows SQL, result tables and inline charts that can be pinned to Charts & Analytics.
- Prompt `copilot-v2`: aggregate each table before cross-dataset joins (fixes double-counting found in live testing).
- New settings: `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES`, `LLM_RETRY_BACKOFF_SECONDS`, `MAX_AGENT_STEPS`, `MAX_TOOL_CALLS`, `MAX_TOOL_OUTPUT_CHARS`, `MAX_CONTEXT_MESSAGES`, `MAX_PREVIEW_ROWS`.
- Dataset ingestion (FR-01–03): CSV upload with type/size/empty validation, DuckDB → Parquet storage, column profiling, list/detail/sample rows, deletion.
- Data-quality report (`GET /datasets/{id}/quality`): missing values, duplicate rows, unique counts, constant/empty columns, 1.5×IQR outliers.
- Charts: `POST /datasets/{id}/charts` (bar, line, pie, scatter, histogram; sum/avg/count/min/max/ratio; time grains) and data-driven `GET /datasets/{id}/charts/suggestions` (monthly trends, totals by category/channel, distributions, spend vs revenue, monthly ROAS).
- Analysis sessions with multi-dataset selection and active dataset (`/api/v1/sessions`, `PUT /sessions/{id}/datasets`); `POST /sessions/{id}/queries` builds context from all authorized selected datasets (`403 DATASET_NOT_IN_SESSION` outside the selection).
- `GET /api/v1/system` (non-secret configuration).
- Multi-page frontend with `react-router-dom`: Overview, AI Copilot, Datasets, Charts & Analytics, Data Quality, Settings; multi-file drag-and-drop upload with per-file progress, failure list and retry; workspace-wide dataset selection; chart grid with pin, expand and CSV export.
- ADR-0006 (frontend routing and session-held workspace state).
- Phase 1 application foundation:
  - FastAPI modular monolith under `backend/` (`create_app`, Pydantic `Settings`, structured JSON logging with secret redaction, `X-Request-ID`, global `ErrorEnvelope` handlers, SQLite + SQLAlchemy 2.0 initialization, `/api/v1/health`, `/health`, `/ready`, `LLMProvider` abstraction + factory, and Pytest unit/integration suite).
  - React + Vite + TypeScript + Tailwind CSS + Recharts workspace under `frontend/` (`Header`, `Sidebar`, `WorkspacePage`, `DatasetSection`, `AnalysisWorkspace`, `ChartCard`, centralized `apiRequest`/`ApiClientError`, `useBackendHealth` hook, and Vitest test suite).
  - `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `scripts/dev.sh`, and `scripts/verify.sh`.
- Repository documentation hierarchy (`docs/`), project state trackers (`docs/project/`), and ADR template (`docs/decisions/`).
- Canonical agent instructions (`AGENTS.md`, `backend/AGENTS.md`, `frontend/AGENTS.md`).
- Agent adapters (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/`) and reusable task workflows (`.agent/workflows/`).
- Baseline `.env.example` template and root `README.md`.

### Changed
- Replaced the Phase 1 single-screen `WorkspacePage` with the routed `AppShell`.
- `backend/pyproject.toml`: added `python-multipart`; removed mypy `python_version` pin.
- CORS now allows `PUT`.
