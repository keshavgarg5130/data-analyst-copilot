# Development Guide

> **Status:** Pre-implementation bootstrap. Application manifests (`backend/pyproject.toml`, `frontend/package.json`, `docker-compose.yml`) have not been created yet. Setup commands below will be finalized as Phase 1 scaffolding is added.

## Prerequisites (Target Stack)

- **Python:** 3.11+
- **Node.js:** 20+ (with npm or pnpm, decided during Phase 1 frontend setup)
- **Docker:** Docker Engine / Docker Desktop with Compose v2
- **Google Gemini API Key:** Required for live AI queries (not required for mocked unit/integration tests)

## Environment Configuration

1. Copy [.env.example](../../.env.example) to `.env` at the repository root (when backend/frontend config loaders are added).
2. Populate `GEMINI_API_KEY` locally. Never commit `.env`.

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
| `GEMINI_API_KEY` | Backend | Google Gemini API secret key (never exposed to frontend) |
| `GEMINI_MODEL` | Backend | Default Gemini model identifier |
| `VITE_API_BASE_URL` | Frontend | Base URL used by Vite client to reach FastAPI |

## Planned Verification Commands

Once scaffolding is implemented in Phase 1:
- **Backend Tests:** `pytest` inside `backend/`
- **Frontend Tests:** `npm test` (Vitest) inside `frontend/`
- **Containers:** `docker compose up --build`
