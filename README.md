# Data Analyst Copilot

An AI-assisted data analyst platform built with **React + Vite + TypeScript**, **Python + FastAPI**, **Pandas + DuckDB**, **SQLite + SQLAlchemy**, **Google Gemini API**, and **Docker**.

> **Project Status:** Dataset ingestion, profiling, data quality, computed charts, multi-dataset analysis sessions and a Gemini-powered Copilot (tool-calling agent with read-only SQL across selected datasets) are implemented behind a six-page React workspace. Set `GEMINI_API_KEY` in `.env` to enable Copilot answers. See [docs/project/feature-status.md](docs/project/feature-status.md).

## Using the Workspace

| Page | Route | What it does |
| :--- | :--- | :--- |
| Overview | `/` | Dataset/row/column totals, recent uploads and sessions, quick links |
| AI Copilot | `/copilot` | Ask questions across all selected datasets; answers show the SQL, result table and optional chart (needs `GEMINI_API_KEY`) |
| Datasets | `/datasets` | Upload several CSVs at once (picker or drag-and-drop), select/activate/delete datasets, view column profiles and sample rows |
| Charts & Analytics | `/charts` | Charts computed from your data: suggestions per selected dataset, chart builder, pinned charts, expand and CSV export |
| Data Quality | `/quality` | Missing values, duplicates, unique counts, outliers per dataset |
| Settings | `/settings` | Workspace session, AI provider status, backend limits |

The dataset selection (and the active dataset) is shared by every page and saved in the backend analysis session, so it survives navigation and refreshes.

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
