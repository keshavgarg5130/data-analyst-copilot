# Backend Architecture

> **Status:** Phase 1 Foundation Implemented (`main.py`, `core/`, `api/routes/health.py`, `db/database.py`, `services/health_service.py`, `ai/providers/`). Feature modules for datasets, analytics, and Gemini orchestration remain planned for Phases 2–3. Follows [backend/AGENTS.md](../../backend/AGENTS.md).

---

## 1. Package Layout (Actual Phase 1 + Planned Extensions)

```text
backend/
├── AGENTS.md
├── pyproject.toml               # Python >=3.9 compatible; FastAPI, Pydantic, SQLAlchemy, DuckDB, Pandas
├── Dockerfile                   # Python 3.11-slim container
├── app/
│   ├── main.py                  # create_app(), lifespan (init_db), CORS, X-Request-ID, error handlers
│   ├── core/
│   │   ├── config.py            # Pydantic BaseSettings reading .env / env vars
│   │   ├── logging.py           # Structured JSON logging with request_id & secret redaction
│   │   └── exceptions.py        # AppError hierarchy -> HTTP status & ErrorEnvelope mapping
│   ├── api/
│   │   ├── deps.py              # FastAPI Depends() providers (settings, DB session, services)
│   │   ├── router.py            # Aggregates v1 routers under /api/v1
│   │   └── routes/
│   │       ├── health.py        # GET /api/v1/health, /health, /ready (implemented)
│   │       ├── datasets.py      # (planned Phase 2)
│   │       ├── sessions.py      # (planned Phase 3)
│   │       └── queries.py       # (planned Phase 3)
│   ├── db/
│   │   ├── database.py          # SQLAlchemy 2.0 engine, SQLite PRAGMAs, init_db, check_db_connection
│   │   └── models/
│   │       └── base.py          # DeclarativeBase & UTC TimestampMixin (feature models planned)
│   ├── schemas/                 # Pydantic v2 DTOs (common.py, health.py implemented)
│   ├── services/                # Use-case orchestration (health_service.py implemented)
│   ├── repositories/            # (planned Phase 2+) SQLAlchemy persistence per aggregate
│   ├── analytics/               # (planned Phase 2+) DuckDB + Pandas analytical engine
│   └── ai/                      # LLM orchestration & provider abstraction
│       ├── providers/
│       │   ├── base.py          # LLMProvider Protocol & normalized DTOs (implemented)
│       │   ├── factory.py       # Provider factory (implemented; raises until Phase 3 Gemini adapter)
│       │   └── gemini.py        # (planned Phase 3)
│       ├── agent/               # (planned Phase 3) Bounded orchestrator
│       └── tools/               # (planned Phase 3) Controlled ToolRegistry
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
| **Analytics (`analytics/`)** | `duckdb`, `pandas`, `sqlglot` (or AST parser), `core/` | SQLite metadata mutations, Gemini API calls |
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
