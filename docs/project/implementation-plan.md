# Implementation Plan — Data Analyst Copilot

> **Status:** Phase 0 complete (Agent & Documentation Infrastructure). Phases 1–4 are planned and not yet started.

---

## Phase 0: Repository & Agent Infrastructure (Complete)
- Establish canonical `AGENTS.md`, scoped `backend/AGENTS.md` and `frontend/AGENTS.md`.
- Configure agent adapters (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/`) and reusable `.agent/workflows/`.
- Create `docs/` hierarchy, project state trackers, `.env.example`, `CHANGELOG.md`, and `README.md`.

## Phase 1: Core Scaffolding & Health Probes (Planned)
- Initialize `backend/` (`pyproject.toml`, FastAPI app factory, `pydantic-settings`, structured error handler, `/health` & `/ready`, `pytest` setup).
- Initialize `frontend/` (Vite + React + TypeScript strict config, centralized API client, `vitest` + React Testing Library setup).
- Add root `docker-compose.yml` and service `Dockerfile`s; verify container builds and `README.md` setup commands.
- Record initial architecture ADRs (e.g., dual SQLite + DuckDB storage).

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
