# Development Guide

> **Status:** Phases 1–3 are runnable locally via `backend/.venv`, `frontend/node_modules`, `scripts/dev.sh`, and `scripts/verify.sh`. Container manifests (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`) are created but not yet verified via `docker compose up --build`. Copilot AI tests are offline; set `GEMINI_API_KEY` only when intentionally making live Gemini calls.

## Prerequisites

- **Python:** `3.9+` locally (`3.9.6` verified on macOS; Docker uses `3.11-slim`)
- **Node.js:** `20+` (`v22.23.3` and npm `10.9.9` verified)
- **Docker:** Docker Engine / Docker Desktop with Compose v2
- **Google Gemini API Key:** Required for live Copilot messages (`POST /api/v1/sessions/{session_id}/messages`); not required for dataset/session/direct-SQL endpoints or offline tests. Missing key returns `501 AI_PROVIDER_NOT_CONFIGURED`.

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
| `MAX_UPLOAD_MB` | Backend | Maximum permitted upload file size in megabytes (default `50`) |
| `MAX_DATASET_ROWS` | Backend | Maximum accepted CSV data rows per dataset (default `200000`, range `1`–`5000000`) |
| `MAX_DATASET_COLUMNS` | Backend | Maximum accepted CSV columns per dataset (default `200`, range `1`–`2000`) |
| `QUERY_TIMEOUT_SECONDS` | Backend | Maximum DuckDB analytical query runtime (default `15`, range `1`–`300`) |
| `MAX_QUERY_ROWS` | Backend | Upper bound on returned analytical result rows (default `1000`, range `1`–`10000`) |
| `MAX_AGENT_STEPS` | Backend | Maximum Copilot orchestration steps per turn (default `5`, range `1`–`20`) |
| `MAX_TOOL_CALLS` | Backend | Maximum tool invocations per Copilot turn (default `12`, range `1`–`50`) |
| `MAX_TOOL_OUTPUT_CHARS` | Backend | Maximum serialized tool output passed back to the model/persisted args (default `12000`, range `1000`–`100000`) |
| `MAX_CONTEXT_MESSAGES` | Backend | Recent session messages included in Copilot history (default `10`, range `1`–`100`) |
| `MAX_PREVIEW_ROWS` | Backend | Upper bound for `get_sample_rows` previews (default `20`, range `1`–`100`) |
| `LLM_PROVIDER` | Backend | Configured LLM provider identifier (`gemini`; unsupported values fail explicitly) |
| `GEMINI_API_KEY` | Backend | Google Gemini API secret key (never exposed to frontend; missing key returns `501 AI_PROVIDER_NOT_CONFIGURED`) |
| `GEMINI_MODEL` | Backend | Default Gemini model identifier (default `gemini-2.5-flash`) |
| `LLM_TIMEOUT_SECONDS` | Backend | Provider request timeout in seconds (default `30`, range `1`–`300`) |
| `LLM_MAX_RETRIES` | Backend | Retries for transient Gemini `429`/`5xx` errors (default `2`, range `0`–`5`) |
| `LLM_RETRY_BACKOFF_SECONDS` | Backend | Base retry backoff in seconds (default `0.5`, range `0.0`–`10.0`) |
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
