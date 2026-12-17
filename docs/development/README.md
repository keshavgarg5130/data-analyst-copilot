# Development Guide

> **Status:** Phase 1 foundation is runnable locally via `backend/.venv`, `frontend/node_modules`, `scripts/dev.sh`, and `scripts/verify.sh`. Container manifests (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`) are created but not yet verified via `docker compose up --build`.

## Prerequisites

- **Python:** `3.9+` locally (`3.9.6` verified on macOS; Docker uses `3.11-slim`)
- **Node.js:** `20+` (`v22.23.3` and npm `10.9.9` verified)
- **Docker:** Docker Engine / Docker Desktop with Compose v2
- **Google Gemini API Key:** Deferred until Phase 3 AI integration (not required for Phase 1 foundation or tests)

## Environment Configuration

1. Copy [.env.example](../../.env.example) to `.env` at the repository root.
2. Adjust local paths or ports if needed. Never commit `.env` or real secrets.

### Documented Environment Variables

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `APP_ENV` | Backend | Runtime environment (`development`, `test`, `production`) |
| `APP_HOST` / `APP_PORT` | Backend | Bind host and port for FastAPI server |
| `LOG_LEVEL` | Backend | Application logging verbosity |
| `CORS_ORIGINS` | Backend | Comma-separated allowed frontend origins |
| `DATABASE_URL` | Backend | SQLAlchemy connection string for SQLite metadata DB |
| `DUCKDB_DIR` | Backend | Directory for DuckDB analytical workspace storage |
| `UPLOAD_DIR` | Backend | Sandboxed storage directory for uploaded datasets |
| `MAX_UPLOAD_MB` | Backend | Maximum permitted upload file size in megabytes |
| `QUERY_TIMEOUT_SECONDS` | Backend | Maximum DuckDB analytical query runtime |
| `MAX_QUERY_ROWS` | Backend | Upper bound on returned analytical result rows |
| `LLM_PROVIDER` | Backend | Configured LLM provider identifier (`gemini`) |
| `GEMINI_API_KEY` | Backend | Google Gemini API secret key (never exposed to frontend) |
| `GEMINI_MODEL` | Backend | Default Gemini model identifier |
| `VITE_API_BASE_URL` | Frontend | Base URL used by Vite client to reach FastAPI |

## Local Setup & Commands

### Install Dependencies
```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install --upgrade pip setuptools wheel
backend/.venv/bin/pip install -e "backend[dev]"

cd frontend && npm install
```

### Run Locally
```bash
./scripts/dev.sh
```
Or run independently:
- **Backend:** `cd backend && ./.venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`
- **Frontend:** `cd frontend && npm run dev`

### Run Verification
```bash
./scripts/verify.sh
```
Or individually:
- **Backend Tests, Lint & Typecheck:** `cd backend && ./.venv/bin/pytest && ./.venv/bin/ruff check app tests && ./.venv/bin/mypy app`
- **Frontend Tests, Typecheck & Build:** `cd frontend && npm test && npm run typecheck && npm run build`
- **Containers (not yet verified):** `docker compose up --build`
