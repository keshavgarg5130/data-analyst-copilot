# Changelog

All notable changes to **Data Analyst Copilot** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Phase 1 application foundation:
  - FastAPI modular monolith under `backend/` (`create_app`, Pydantic `Settings`, structured JSON logging with secret redaction, `X-Request-ID`, global `ErrorEnvelope` handlers, SQLite + SQLAlchemy 2.0 initialization, `/api/v1/health`, `/health`, `/ready`, `LLMProvider` abstraction + factory, and Pytest unit/integration suite).
  - React + Vite + TypeScript + Tailwind CSS + Recharts workspace under `frontend/` (`Header`, `Sidebar`, `WorkspacePage`, `DatasetSection`, `AnalysisWorkspace`, `ChartCard`, centralized `apiRequest`/`ApiClientError`, `useBackendHealth` hook, and Vitest test suite).
  - `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `scripts/dev.sh`, and `scripts/verify.sh`.
- Repository documentation hierarchy (`docs/`), project state trackers (`docs/project/`), and ADR template (`docs/decisions/`).
- Canonical agent instructions (`AGENTS.md`, `backend/AGENTS.md`, `frontend/AGENTS.md`).
- Agent adapters (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/`) and reusable task workflows (`.agent/workflows/`).
- Baseline `.env.example` template and root `README.md`.
