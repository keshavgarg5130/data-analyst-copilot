# Feature Status

> **Governance Rule:** Every major feature must update this file before completion per [AGENTS.md](../../AGENTS.md#12-documentation-maintenance-rules-governance). Never mark a feature as `Verified` unless automated tests have been run and observed passing.

**Last Updated:** 2026-12-17

## Status Legend

- `Not Started` — Planned, no implementation exists yet.
- `In Progress` — Partial implementation exists; not yet complete or verified.
- `Implemented (Unverified)` — Code exists, automated verification incomplete.
- `Verified` — Implemented, documented, and passing automated tests.

## Capability Matrix

| Area | Feature | Status | Notes / Verification |
| :--- | :--- | :--- | :--- |
| **Repo & Governance** | Agent instructions, adapters, docs & workflows | `Verified` | Documentation & link validation completed during Phase 0 bootstrap. |
| **Platform** | Backend FastAPI scaffold (`/api/v1/health`, `/health`, `/ready`, SQLite init, structured errors & logging) | `Verified` | `backend/.venv/bin/pytest` (11 passed), `ruff` passed, `mypy` (28 files) passed. |
| **Platform** | Frontend React + Vite + TS + Tailwind + Recharts scaffold & API health status | `Verified` | `npm test` (2 files, 4 tests passed), `npm run typecheck`, `npm run build` passed. |
| **Platform** | Verification & dev scripts (`scripts/verify.sh`, `scripts/dev.sh`) | `Verified` | `./scripts/verify.sh` executed and passed end-to-end. |
| **Platform** | Docker & Docker Compose setup (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`) | `Implemented (Unverified)` | Container manifests created; `docker compose up --build` not yet executed. |
| **Datasets** | Dataset upload & safe storage (FR-01) | `Not Started` | Planned in Phase 2. |
| **Datasets** | Schema profiling & preview (FR-02) | `Not Started` | Planned in Phase 2. |
| **Datasets** | Dataset list & deletion (FR-03) | `Not Started` | Planned in Phase 2. |
| **Copilot & AI** | Persistent analysis sessions (FR-04) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Gemini NL-to-SQL adapter (FR-05) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Read-only DuckDB SQL validator & runner (FR-06) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Results table & chart rendering (FR-07) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Direct SQL editing & re-run (FR-08) | `Not Started` | Planned in Phase 3. |
| **Export** | Query result CSV/JSON export (FR-09) | `Not Started` | Planned in Phase 4 / Backlog. |
