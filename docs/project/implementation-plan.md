# Implementation Plan — Data Analyst Copilot

> **Status:** Phases 0 and 1 complete (Phase 1 Docker Compose manifests created, pending container build verification). Phases 2–4 remain planned and not yet started.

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

## Phase 2: Dataset Ingestion, Profiling & Persistence (Planned)
- SQLAlchemy 2.0 models (`datasets`) and repository layer over SQLite (plus Alembic initialization if needed).
- Safe file upload storage, DuckDB view/table registration, and Pandas/DuckDB schema profiling.
- Endpoints: `POST /api/v1/datasets`, `GET /api/v1/datasets`, `GET /api/v1/datasets/{id}`, `DELETE /api/v1/datasets/{id}`.
- Frontend dataset uploader, dataset list, schema/profile inspector, and loading/error/empty states.
- Update `docs/api/README.md` and `docs/project/feature-status.md`.

## Phase 3: AI Copilot, SQL Guardrails & Query Execution (Planned)
- SQLAlchemy models & repositories for `analysis_sessions`, `messages`, and `query_executions`.
- Google Gemini backend adapter with structured JSON outputs (SQL + explanation + optional chart hint).
- Read-only SQL AST/statement validator + timeout/row-limit enforcement in DuckDB runner.
- Endpoints for sessions and natural-language/SQL query execution.
- Frontend copilot chat workspace, SQL preview, result table (with truncation indicator), and chart visualization.
- Comprehensive `pytest` (mocked Gemini) and `vitest` suites.

## Phase 4: Hardening, Observability & Release Readiness (Planned)
- Request ID propagation, structured logging, rate-limit/retry hardening, and edge-case tests (malformed CSVs, empty tables, Gemini timeouts).
- Run `.agent/workflows/release-check.md`, update `CHANGELOG.md`, and tag initial release.
