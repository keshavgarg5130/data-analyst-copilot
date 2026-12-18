# Implementation Plan — Data Analyst Copilot

> **Status:** Phases 0, 1, 2, and 3 complete and verified offline (Phase 2 delivered CSV-only ingestion per ADR-0006; Phase 3 AI verification uses `FakeLLMProvider`/mocked SDK and requires `GEMINI_API_KEY` for live calls). Docker Compose manifests exist but container build/runtime verification and live Gemini verification remain pending. Phase 4 remains planned.

---

## Phase 0: Repository & Agent Infrastructure (Complete)
- Establish canonical `AGENTS.md`, scoped `backend/AGENTS.md` and `frontend/AGENTS.md`.
- Configure agent adapters (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/`) and reusable `.agent/workflows/`.
- Create `docs/` hierarchy, project state trackers, `.env.example`, `CHANGELOG.md`, and `README.md`.

## Phase 1: Core Scaffolding & Health Probes (Implemented; Docker Build Unverified)
- Initialized `backend/` (`pyproject.toml`, FastAPI app factory, `pydantic-settings`, structured JSON logging, `X-Request-ID`, global error envelope handler, SQLite + SQLAlchemy 2.0 initialization, `/api/v1/health`, `/health`, `/ready`, `LLMProvider` abstraction + factory, and `pytest` unit/integration suite).
- Initialized `frontend/` (Vite + React + TypeScript strict config, Tailwind CSS v4, Recharts, centralized API client, `WorkspacePage` + `Sidebar` + `Header` + `DatasetSection` + `AnalysisWorkspace` + `ChartCard`, `vitest` + React Testing Library suite).
- Added `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `docker-compose.yml`, `scripts/dev.sh`, and `scripts/verify.sh` (container build via `docker compose up --build` not yet verified).
- Foundational ADRs `0001`–`0005` recorded and accepted under `docs/decisions/`.

## Phase 2: Dataset Ingestion, Profiling & Persistence (Complete — CSV-Only)
- SQLAlchemy 2.0 `Dataset` model and repository layer over SQLite (Alembic deferred until schema evolution beyond initial tables).
- Safe CSV upload storage (`UPLOAD_DIR/<uuid>.csv`), DuckDB materialization (`ds_<uuid_hex>`), and Pandas schema profiling.
- Endpoints: `POST /api/v1/datasets`, `GET /api/v1/datasets`, `GET /api/v1/datasets/{id}`, `DELETE /api/v1/datasets/{id}`.
- Frontend dataset uploader, dataset list, schema/profile inspector, delete confirmation, and loading/error/empty/retry states.
- Updated API docs, architecture/development docs, `.env.example`, ADR-0006, feature status, and handoff records.
- Deferred: Parquet ingestion, sample-row previews.

## Phase 3: AI Copilot, SQL Guardrails & Query Execution (Complete — Offline-Verified)
- SQLAlchemy models & repositories for `analysis_sessions` and `chat_messages` (a separate `query_executions` audit table/log remains deferred).
- Google Gemini backend adapter (`google-genai`) with timeout/retries/error mapping behind `LLMProvider`; deterministic `FakeLLMProvider` for tests. Live Gemini calls require `GEMINI_API_KEY`.
- Bounded tool-calling orchestrator (`max_agent_steps`, `max_tool_calls`, bounded history/tool output) and explicit 8-tool registry including structured aggregation, comparison, anomaly detection, chart data, sample rows, and read-only SQL.
- Read-only SQLGlot AST validator + timeout/row-limit enforcement in isolated DuckDB runner.
- Endpoints for sessions (`/api/v1/sessions`, `/messages`, `/sql`), dataset schema/profile/analyze helpers, and session-scoped direct SQL execution.
- Frontend Copilot workspace (sessions, chat, tool activity, results table with truncation indicator, Recharts charts, SQL runner).
- Backend Pytest (mocked Gemini/SDK) and frontend Vitest suites; live Gemini and Docker Compose runtime remain unverified.

## Phase 4: Hardening, Observability & Release Readiness (Planned)
- Request ID propagation, structured logging, rate-limit/retry hardening, and edge-case tests (malformed CSVs, empty tables, Gemini timeouts).
- Run `.agent/workflows/release-check.md`, update `CHANGELOG.md`, and tag initial release.
