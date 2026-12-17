# Data Analyst Copilot

An AI-assisted data analyst platform built with **React + Vite + TypeScript**, **Python + FastAPI**, **Pandas + DuckDB**, **SQLite + SQLAlchemy**, **Google Gemini API**, and **Docker**.

> **Project Status:** Pre-implementation bootstrap. The repository structure, agent instructions, documentation hierarchy, and project tracking files are in place. Application source code (`backend/app/`, `frontend/src/`) has not been implemented yet. See [docs/project/feature-status.md](docs/project/feature-status.md).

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

> **Note:** Local backend/frontend run commands will be enabled once Phase 1 scaffolding is implemented. See [docs/development/README.md](docs/development/README.md) for environment variable definitions and planned setup conventions, and [.env.example](.env.example) for required configuration keys.
