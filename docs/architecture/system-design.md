# System Design

> **Status:** Approved Target Design (Pre-Implementation). See [docs/project/feature-status.md](../project/feature-status.md) for current implementation progress.

---

## 1. Frontend Architecture

The frontend is a client-rendered Single Page Application built with **React + Vite + TypeScript** (`strict: true`), styled with **Tailwind CSS**, and configured with **Recharts** for visualizations.

- **Feature-Based Structure:** Domain UI, hooks, and tests are grouped under `src/features/` (`datasets`, `sessions`, `copilot-chat`, `query-results`, `charts`), keeping cross-feature coupling low.
- **Typed API Boundary:** All HTTP calls go through `src/api/client.ts` using `VITE_API_BASE_URL`, normalizing backend `error` envelopes into `ApiClientError` and passing `AbortSignal` for query cancellation.
- **State Partitioning:**
  - *Server state* (datasets, profiles, sessions, messages) managed in custom hooks or a dedicated query cache.
  - *URL state* for active `sessionId` / `datasetId`.
  - *Local UI state* for input drafts, modal visibility, and table pagination/sorting.
- **Safe Rendering:** AI explanations and dataset cell values are rendered as escaped text/safe Markdown—never raw HTML injection. See [Frontend Architecture](frontend-architecture.md).

---

## 2. Backend Architecture

The backend is a **Python 3.11+ / FastAPI** modular monolith structured around strict dependency direction:

```text
API Routers (app/api/)
    │  depends on
    ▼
Services & Agent Orchestrator (app/services/, app/ai/orchestrator.py)
    │  coordinates
    ├──▶ Repositories (app/repositories/) ──▶ SQLite (SQLAlchemy 2.0)
    ├──▶ Analytics (app/analytics/)       ──▶ DuckDB + Pandas
    └──▶ LLM Provider (app/ai/providers/) ──▶ Google Gemini API
```

- **Request Correlation:** Middleware assigns or propagates `X-Request-ID` on every request and attaches it to structured logs and error responses.
- **Threadpool Offloading:** CPU-bound Pandas profiling and DuckDB queries run off the asyncio event loop (`def` endpoints or `anyio.to_thread.run_sync`).
- **Domain Exceptions:** Services raise typed domain errors (`DatasetNotFoundError`, `UnsafeQueryError`, `QueryTimeoutError`, `LLMProviderError`), mapped centrally to HTTP status codes and the standard JSON error envelope. See [Backend Architecture](backend-architecture.md).

---

## 3. Database Architecture (Dual-Engine)

### Transactional Metadata Store (SQLite + SQLAlchemy 2.0)
Owns durable application state configured via `DATABASE_URL`:
- `datasets`: `id` (UUID), `name`, `original_filename`, `storage_path`, `file_format`, `file_size_bytes`, `row_count`, `column_count`, `schema_json`, `profile_json`, `duckdb_view_name`, `created_at`, `updated_at`.
- `analysis_sessions`: `id` (UUID), `dataset_id` (FK -> `datasets.id`), `title`, `created_at`, `updated_at`.
- `messages`: `id` (UUID), `session_id` (FK -> `analysis_sessions.id`), `role` (`user` | `assistant`), `content`, `created_at`.
- `query_executions`: `id` (UUID), `session_id` (FK), `message_id` (FK, nullable), `dataset_id` (FK), `source` (`agent` | `manual`), `sql_text`, `status` (`succeeded` | `rejected` | `failed` | `timed_out`), `row_count`, `truncated`, `duration_ms`, `chart_spec_json`, `error_code`, `created_at`.

Operational rules: `PRAGMA foreign_keys=ON`, WAL mode for read concurrency, explicit service-layer transactions, and Alembic migrations once schemas stabilize ([ADR-0004](../decisions/0004-sqlite-initial-persistence.md)).

### Analytical Store (DuckDB)
Owns analytical execution over uploaded tabular files stored under `UPLOAD_DIR` / `DUCKDB_DIR`:
- Each registered dataset maps to a deterministic, read-only analytical table/view scoped by dataset UUID (e.g., `ds_<uuid_hex>`).
- Connections run with restricted external access, memory/thread caps, `QUERY_TIMEOUT_SECONDS`, and `MAX_QUERY_ROWS` truncation ([ADR-0002](../decisions/0002-duckdb-analytical-sql.md)).

---

## 4. AI Orchestration

All AI capabilities are isolated inside `backend/app/ai/`:
- **Provider Abstraction (`LLMProvider`):** Decouples orchestration logic from the `google-genai` SDK so testing uses deterministic fakes and future models/providers can be swapped cleanly ([ADR-0003](../decisions/0003-gemini-provider-abstraction.md)).
- **Orchestrator Loop:** Coordinates bounded tool-calling turns (inspect schema -> sample/profile if needed -> generate SQL -> execute read-only SQL -> optionally recommend chart -> synthesize grounded explanation).
- **Controlled Tool Execution:** Only tools registered in the explicit [Tool Registry](../ai/tool-registry.md) with Pydantic-validated arguments can run ([ADR-0005](../decisions/0005-controlled-tool-execution.md)). See [Agent Design](../ai/agent-design.md).

---

## 5. Analytics Engine

Implemented under `backend/app/analytics/`:
- **Ingestion & Profiling (Pandas + DuckDB):** Validates file readability/encoding, infers column types, computes row count, null counts, distinct counts, numeric min/max/mean/quantiles, and bounded sample rows (`LIMIT <= 20`).
- **SQL Safety Validator:** Parses and inspects SQL before DuckDB execution—only single-statement `SELECT` or `WITH` queries referencing registered dataset relations are permitted.
- **Query Runner:** Executes validated SQL in an isolated DuckDB connection, enforces timeout interruption and `MAX_QUERY_ROWS + 1` fetch to detect truncation accurately, and serializes typed column metadata + JSON-safe row values.

---

## 6. Infrastructure & Deployment

- **Containerization (Planned Phase 1):**
  - `backend/Dockerfile`: Python 3.11-slim image running `uvicorn` / `gunicorn` with non-root user.
  - `frontend/Dockerfile`: Multi-stage Node build producing static assets served by Nginx (or Vite dev server in local compose profile).
  - `docker-compose.yml`: Orchestrates `backend` and `frontend` services with named/bind volumes for `DATABASE_URL` SQLite storage, `UPLOAD_DIR`, and `DUCKDB_DIR`.
- **Operational Probes:** Unversioned `GET /health` (process liveness) and `GET /ready` (verifies SQLite + DuckDB + filesystem writability).
- **Configuration:** Strictly driven by environment variables documented in [.env.example](../../.env.example) and [docs/development/README.md](../development/README.md).

---

## Related Documents

- [Architecture Overview](overview.md) | [Data Flow](data-flow.md)
- [Backend Architecture](backend-architecture.md) | [Frontend Architecture](frontend-architecture.md)
- [Security Specification](../engineering/security.md) | [Testing Strategy](../engineering/testing-strategy.md)
- [API Contracts](../api/api-contracts.md)
