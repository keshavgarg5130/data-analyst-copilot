# System Design

> **Status:** Phases 1–3 implemented and verified offline (health probes, CSV-only dataset workflow, sessions, Copilot orchestration with mocked AI, read-only SQL validation/analytics, frontend workspace). Live Gemini and Docker Compose runtime remain unverified. See [docs/project/feature-status.md](../project/feature-status.md) for current implementation progress.

---

## 1. Frontend Architecture

The frontend is a client-rendered Single Page Application built with **React + Vite + TypeScript** (`strict: true`), styled with **Tailwind CSS**, and configured with **Recharts** for visualizations.

- **Feature-Based Structure:** Domain UI, hooks, and tests are grouped under `src/features/` (`datasets`, `copilot-chat`), with shared UI/chart primitives in `src/components/` and URL/API helpers in `src/api/` and `src/utils/`.
- **Typed API Boundary:** All HTTP calls go through `src/api/client.ts` using `VITE_API_BASE_URL`, normalizing backend `error` envelopes into `ApiClientError` and passing `AbortSignal` for cancellation. Endpoint wrappers live in `api/{health,datasets,sessions}.ts`.
- **State Partitioning:**
  - *Server state* (datasets, profiles, sessions, messages) managed in custom hooks (`useDatasets`, `useCopilotSessions`, `useBackendHealth`).
  - *Selection state* for active dataset/session managed in the workspace components rather than a router URL (no React Router dependency yet).
  - *Local UI state* for input drafts, pending states, SQL runner input, and error/retry state.
- **Safe Rendering:** AI explanations and dataset cell values are rendered as plain escaped React text—never raw HTML injection. See [Frontend Architecture](frontend-architecture.md).

---

## 2. Backend Architecture

The backend is a **Python 3.9+ / FastAPI** modular monolith (Docker image uses Python 3.11) structured around strict dependency direction:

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
- **Domain Exceptions:** Services raise typed domain errors (`DatasetNotFoundError`, `SessionNotFoundError`, `DatasetAccessError`, `UnsafeQueryError`, `QueryTimeoutError`, `AIProviderError`, `ProviderNotConfiguredError`, etc.), mapped centrally to HTTP status codes and the standard JSON error envelope. See [Backend Architecture](backend-architecture.md).

---

## 3. Database Architecture (Dual-Engine)

### Transactional Metadata Store (SQLite + SQLAlchemy 2.0)
Owns durable application state configured via `DATABASE_URL`:
- `datasets` (implemented Phase 2): `id` (UUID), `filename` (sanitized display name), `stored_filename` (`<uuid>.csv`), `file_path` (internal absolute path, never exposed), `file_size`, `row_count`, `column_count`, `columns` (JSON schema metadata), `profile` (JSON profile stats), `created_at`, `updated_at`.
- `analysis_sessions` (implemented Phase 3): `id` (UUID), `title`, `dataset_ids` (JSON list of UUID strings, up to 10), `created_at`, `updated_at`, with cascade-deleted messages.
- `chat_messages` (implemented Phase 3): `id` (UUID), `session_id` (FK -> `analysis_sessions.id`), `role` (`user` | `assistant`), `content`, optional JSON `tool_calls`, `tool_results`, `chart_data`, `table_data`, `assumptions`, `limitations`, `created_at`, `updated_at`.
- `query_executions` (deferred): a separate query-execution audit table/log is not implemented; direct `/sql` calls are stateless and assistant tool activity is embedded in `chat_messages`.

Operational rules: `PRAGMA foreign_keys=ON`, WAL mode for read concurrency, explicit service-layer transactions, and Alembic migrations once schemas stabilize ([ADR-0004](../decisions/0004-sqlite-initial-persistence.md)).

### Analytical Store (DuckDB)
Owns analytical execution over uploaded tabular files stored under `UPLOAD_DIR` / `DUCKDB_DIR`:
- Each registered dataset maps to a deterministic, read-only analytical table/view scoped by dataset UUID (e.g., `ds_<uuid_hex>`).
- Connections run with restricted external access, memory/thread caps, `QUERY_TIMEOUT_SECONDS`, and `MAX_QUERY_ROWS` truncation ([ADR-0002](../decisions/0002-duckdb-analytical-sql.md)).

---

## 4. AI Orchestration

All AI capabilities are isolated inside `backend/app/ai/`:
- **Provider Abstraction (`LLMProvider`):** Decouples orchestration logic from the `google-genai` SDK so testing uses deterministic fakes and future models/providers can be swapped cleanly ([ADR-0003](../decisions/0003-gemini-provider-abstraction.md)).
- **Orchestrator Loop:** `CopilotOrchestrator` coordinates bounded tool-calling turns (inspect schema -> sample/profile/aggregate/compare/anomaly/chart/SQL tools as needed -> synthesize grounded explanation) under `MAX_AGENT_STEPS` and `MAX_TOOL_CALLS`, persisting tool calls/results and extracted table/chart artifacts on assistant messages.
- **Controlled Tool Execution:** Only the 8 tools registered in the explicit [Tool Registry](../ai/tool-registry.md) (`get_dataset_schema`, `get_dataset_profile`, `get_sample_rows`, `aggregate_data`, `compare_datasets`, `execute_readonly_sql`, `detect_anomalies`, `generate_chart_data`) with Pydantic-validated arguments can run ([ADR-0005](../decisions/0005-controlled-tool-execution.md)). See [Agent Design](../ai/agent-design.md).

---

## 5. Analytics Engine

Implemented under `backend/app/analytics/`:
- **Ingestion & Profiling (Pandas + DuckDB, implemented Phase 2):** Validates CSV readability/encoding/structure and configured row/column limits, infers Pandas dtypes and semantic types (`numeric`, `categorical`, `datetime`, `boolean`), computes row count, duplicate row count, per-column missing counts/percentages, unique counts, numeric min/max/mean/median/std, top 5 categorical values, and date-like detection. Materializes each dataset as `ds_<uuid_hex>` in `DUCKDB_DIR/analytics.duckdb`. Bounded sample rows are available through analytics/tool helpers and `GET /api/v1/datasets/{id}/sample`, which the Datasets page uses for its preview.
- **SQL Safety Validator (implemented Phase 3):** `validate_readonly_sql` (`duckdb_runner.py`) uses SQLGlot to parse and inspect SQL before DuckDB execution—allowing a single `SELECT`/`WITH`/set-operation query over registered dataset relations and CTE aliases, while rejecting DDL/DML/external I/O functions/placeholders/unauthorized relations.
- **Query Runner & Analytics (implemented Phase 3):** `run_readonly_query` executes validated SQL on a read-only DuckDB connection with `enable_external_access=False`, memory/thread caps, timer-based interrupt timeout, and `MAX_QUERY_ROWS + 1` fetch for truncation detection, serializing JSON-safe rows. `AnalyticsService` provides schema/profile/sample/aggregate/compare/anomaly/chart helpers and direct read-only SQL execution.

---

## 6. Infrastructure & Deployment

- **Containerization (Manifests implemented; Docker runtime unverified):**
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
