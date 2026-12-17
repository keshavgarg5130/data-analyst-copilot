# Backend Architecture

> **Status:** Phases 1–3 implemented and verified offline (`main.py`, `core/`, `api/routes/{health,datasets,analytics,sessions}.py`, `db/models/{base,dataset,analysis_session,chat_message}.py`, schemas, services `health/dataset/session/copilot`, repositories, `analytics/{csv_ingestion,profiler,duckdb_store,duckdb_runner,analytics_service}.py`, `ai/providers/{base,gemini,fake,factory}.py`, `ai/agent/orchestrator.py`, `ai/tools/registry.py`). Live Gemini calls and Docker runtime remain unverified. Follows [backend/AGENTS.md](../../backend/AGENTS.md), [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md).

---

## 1. Package Layout (Actual Phases 1–3)

```text
backend/
├── AGENTS.md
├── pyproject.toml               # Python >=3.9; FastAPI, Pydantic, SQLAlchemy, DuckDB, Pandas, google-genai, sqlglot
├── Dockerfile                   # Python 3.11-slim container
├── app/
│   ├── main.py                  # create_app(), lifespan (init_db), CORS, X-Request-ID, error handlers
│   ├── core/
│   │   ├── config.py            # Pydantic BaseSettings reading .env / env vars (agent/LLM limits included)
│   │   ├── logging.py           # Structured JSON logging with request_id & secret redaction (numeric token metrics allowed)
│   │   └── exceptions.py        # AppError hierarchy -> HTTP status & ErrorEnvelope mapping
│   ├── api/
│   │   ├── deps.py              # FastAPI Depends() providers (settings, DB session, services)
│   │   ├── router.py            # Aggregates v1 routers under /api/v1
│   │   └── routes/
│   │       ├── health.py        # GET /api/v1/health, /health, /ready
│   │       ├── datasets.py      # CSV dataset upload/list/detail/delete
│   │       ├── analytics.py     # GET /datasets/{id}/(schema|profile), POST /datasets/{id}/analyze
│   │       └── sessions.py      # Session CRUD, /messages, /sql
│   ├── db/
│   │   ├── database.py          # SQLAlchemy 2.0 engine, SQLite PRAGMAs, init_db, check_db_connection
│   │   └── models/
│   │       ├── base.py          # DeclarativeBase & UTC TimestampMixin
│   │       ├── dataset.py       # Dataset metadata/profile model
│   │       ├── analysis_session.py # AnalysisSession with dataset_ids JSON context
│   │       └── chat_message.py  # ChatMessage with tool/chart/table artifacts
│   ├── schemas/                 # Pydantic v2 DTOs (common, health, dataset, analytics, session)
│   ├── services/                # health_service, dataset_service, session_service, copilot_service
│   ├── repositories/            # dataset_repository, session_repository, message_repository
│   ├── analytics/               # csv_ingestion, profiler, duckdb_store, duckdb_runner, analytics_service
│   └── ai/                      # LLM orchestration & provider abstraction
│       ├── providers/
│       │   ├── base.py          # LLMProvider Protocol & normalized DTOs
│       │   ├── factory.py       # create_llm_provider (explicit 501 when key missing/unsupported)
│       │   ├── gemini.py        # GeminiProvider (google-genai, timeout/retries/error mapping)
│       │   └── fake.py          # FakeLLMProvider for deterministic offline tests
│       ├── agent/               # CopilotOrchestrator bounded loop + prompt builder
│       └── tools/               # ToolRegistry allowlist (8 tools) + output compaction
└── tests/
    ├── conftest.py
    ├── unit/
    └── integration/
```

---

## 2. Layer Responsibilities & Dependency Rules

| Layer | Allowed Dependencies | Forbidden Responsibilities |
| :--- | :--- | :--- |
| **Routes (`api/`)** | `schemas/`, `services/`, `api/deps.py` | SQLAlchemy queries, DuckDB SQL, Gemini SDK calls, business rules |
| **Schemas (`schemas/`)** | `pydantic` only | ORM imports, DB sessions, I/O side effects |
| **Services (`services/`)** | `repositories/`, `analytics/`, `ai/`, `core/exceptions.py` | FastAPI `Request`/`Response`/`HTTPException` |
| **Repositories (`repositories/`)** | `models/`, `sqlalchemy.orm.Session` | Calling `session.commit()` arbitrarily across services; HTTP concerns |
| **Analytics (`analytics/`)** | `duckdb`, `pandas`, `sqlglot`, `core/` | SQLite metadata mutations, Gemini API calls |
| **AI (`ai/`)** | `providers/`, `analytics/` (via `ToolRegistry`), `schemas/` | Direct filesystem writes or unvalidated SQL execution |

---

## 3. Routes & Error Handling

- **App Factory (`create_app()`):** Registers lifespan startup checks (validating settings, ensuring `UPLOAD_DIR`/`DUCKDB_DIR` exist, initializing SQLite engine/tables in dev), CORS middleware from `CORS_ORIGINS`, `RequestIDMiddleware`, and global exception handlers.
- **Exception Mapping:** Domain errors inherit from `AppError(code, message, status_code, details)`. Global handlers convert `AppError`, `RequestValidationError` (`422`), and unhandled `Exception` (`500` with opaque message) into the canonical JSON error envelope ([API Contracts](../api/api-contracts.md)).

---

## 4. Database & Transaction Boundaries

- **Session Dependency (`get_db_session`):** Yields a SQLAlchemy `Session` per request and rolls back automatically on unhandled exceptions.
- **Service-Owned Commits:** Services orchestrate multi-step workflows (e.g., store file -> DuckDB register -> repository insert -> `session.commit()`), ensuring compensating cleanup if file/DuckDB or DB commit fails.
- **SQLite Engine Setup:** Configured with `PRAGMA foreign_keys=ON` and WAL mode (`PRAGMA journal_mode=WAL`) at engine connect time.
- **Migrations:** Alembic (`backend/alembic/`) will be introduced before evolving persisted schemas past initial MVP tables, per [backend/AGENTS.md](../../backend/AGENTS.md#7-database-migrations).

---

## Related Documents

- [Architecture Overview](overview.md) | [System Design](system-design.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [API Contracts](../api/api-contracts.md) | [Security Specification](../engineering/security.md)
