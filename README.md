# Data Analyst Copilot

An AI-assisted data analyst platform built with **React + Vite + TypeScript**, **Python + FastAPI**, **Pandas + DuckDB**, **SQLite + SQLAlchemy**, **Google Gemini API**, and **Docker**.

> **Project Status:** Phases 1–3 Complete (offline/mocked AI verification). The FastAPI backend and React + Vite + TypeScript + Tailwind + Recharts frontend provide health probes, CSV dataset upload/profiling/management, persistent analysis sessions, a bounded Gemini tool-calling Copilot orchestrator (requires `GEMINI_API_KEY`, otherwise returns `501 AI_PROVIDER_NOT_CONFIGURED`), read-only DuckDB SQL validation/execution with timeout/row caps, direct session SQL re-run, result tables, and Recharts visualizations. The UI is a six-page workspace (Overview, AI Copilot, Datasets with multi-file upload and dataset selection, Charts & Analytics, Data Quality, Settings). The Datasets page previews sample rows, and Copilot charts can be pinned to Charts & Analytics. Parquet ingestion is deferred; Docker Compose remains unverified; a live Gemini single-dataset turn was verified on 2026-12-18. See [docs/project/feature-status.md](docs/project/feature-status.md).

## Start Here

- **Canonical Agent & Engineering Spec:** [AGENTS.md](AGENTS.md)
- **Backend Conventions:** [backend/AGENTS.md](backend/AGENTS.md)
- **Frontend Conventions:** [frontend/AGENTS.md](frontend/AGENTS.md)
- **Documentation Index:** [docs/README.md](docs/README.md)
- **Requirements & Plan:** [docs/project/requirements.md](docs/project/requirements.md) | [docs/project/implementation-plan.md](docs/project/implementation-plan.md)

## Agent Adapters

This repository is agent-independent and supports multiple AI coding tools out of the box:
- **Antigravity / Gemini:** [GEMINI.md](GEMINI.md)
- **Claude Code:** [CLAUDE.md](CLAUDE.md)
- **Cursor:** [.cursor/rules/core-governance.mdc](.cursor/rules/core-governance.mdc)
- **Workflows:** [.agent/workflows/implement-feature.md](.agent/workflows/implement-feature.md)

## Local Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install backend and frontend dependencies (see [docs/development/README.md](docs/development/README.md) for details):
   ```bash
   python3 -m venv backend/.venv
   backend/.venv/bin/pip install --upgrade pip setuptools wheel
   backend/.venv/bin/pip install -e "backend[dev]"
   cd frontend && npm install && cd ..
   ```
3. Start both backend (`:8000`) and frontend (`:5173`):
   ```bash
   ./scripts/dev.sh
   ```
4. Run all verification checks:
   ```bash
   ./scripts/verify.sh
   ```
