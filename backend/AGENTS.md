# backend/AGENTS.md — Backend Scoped Instructions

> **Scope:** Applies to all files under `backend/`. Extends—and never overrides—the root [AGENTS.md](../AGENTS.md).
> **Current State:** Phases 1–3 implemented and verified offline: foundation, CSV dataset workflow, persistent sessions/messages (`api/routes/sessions.py`, `db/models/{analysis_session,chat_message}.py`, repositories/services/schemas), Gemini adapter (`ai/providers/{base,gemini,fake,factory}.py`), bounded tool-calling orchestrator (`ai/agent/orchestrator.py`), 8-tool registry (`ai/tools/registry.py`), and read-only DuckDB SQL validation/execution plus analytics (`analytics/{duckdb_runner,analytics_service}.py`, `api/routes/analytics.py`). Live Gemini calls require `GEMINI_API_KEY`; Parquet ingestion, Docker verification, and a separate query-execution audit table are deferred.

---

## 1. FastAPI Architecture

Organize `backend/app/` cleanly by responsibility:

```text
backend/
├── AGENTS.md
├── pyproject.toml          # Dependencies, pytest, ruff, mypy config (requires-python >=3.9; Docker uses 3.11)
├── Dockerfile
├── app/
│   ├── main.py             # FastAPI app factory, lifespan, middleware, exception handlers
│   ├── core/               # Settings (pydantic-settings), logging, exceptions
│   ├── api/                # Versioned routers (/api/v1/*), deps, and routes/
│   ├── db/                 # SQLAlchemy engine/session lifecycle (database.py) & ORM models/
│   ├── schemas/            # Pydantic v2 request/response DTOs
│   ├── services/           # Business logic, orchestration, DuckDB/Pandas & AI workflows
│   ├── repositories/       # SQLAlchemy persistence operations (dataset repository implemented)
│   ├── analytics/          # CSV ingestion, Pandas profiler, DuckDB store, SQL validator/runner, AnalyticsService
│   └── ai/                 # LLM provider abstraction, agent/ orchestrator, tools/ registry
└── tests/                  # Pytest unit & integration tests
```

- **App Factory & Lifespan:** Create the FastAPI instance via a factory (`create_app()`) using an `async` lifespan context manager for startup validation, DB initialization, and clean shutdown.
- **Thin Routers:** Route handlers parse parameters, invoke services via `Depends(...)`, and return Pydantic response models. Never place SQLAlchemy queries, DuckDB SQL, or Gemini SDK calls inside routers.
- **Async vs. Sync Execution:** Use `async def` for non-blocking I/O endpoints; offload CPU-bound Pandas/DuckDB work or synchronous SDK calls using FastAPI threadpool execution (`def` route or `anyio.to_thread.run_sync`) so the event loop is never blocked.

---

## 2. Python Typing

- Target Python `>=3.9` compatibility locally (Python `3.11+` in Docker): use `typing.Optional` / `typing.List` / `typing.Dict` or `list[...]` / `dict[...]` cleanly, avoiding `X | Y` union syntax in runtime-evaluated Pydantic/FastAPI signatures while local Python is `3.9`.
- Every function signature, method, class attribute, and module constant must have explicit type annotations.
- Avoid `Any` except at explicit external serialization boundaries; prefer `TypedDict`, `Protocol`, or Pydantic models.
- Configure strict static type checking (`mypy` or `pyright`) when `pyproject.toml` is introduced.

---

## 3. Pydantic (v2)

- Use Pydantic v2 (`BaseModel`, `Field`, `ConfigDict`, `field_validator`, `model_validator`) for:
  - Runtime settings (`pydantic_settings.BaseSettings`).
  - API request and response contracts (`app/schemas/`).
  - Structured outputs parsed from Google Gemini responses (`app/ai/`).
- Set `model_config = ConfigDict(from_attributes=True)` only on response DTOs that map from ORM entities, and `extra="forbid"` on strict request schemas where unexpected keys indicate client bugs.
- Keep request, response, and internal domain schemas distinct so API contracts remain stable when ORM columns evolve.

---

## 4. SQLAlchemy (2.0)

- Use SQLAlchemy 2.0 declarative style with `DeclarativeBase`, `Mapped[...]`, and `mapped_column(...)`.
- Never use legacy `Query` API (`session.query(...)`); use `select(...)`, `session.execute(...)`, and `scalars(...)`.
- Manage sessions via FastAPI dependency injection (`yield session`) with explicit commit/rollback boundaries in the service layer—never commit inside repository methods unless explicitly documented as a unit-of-work boundary.
- Enable SQLite foreign-key enforcement (`PRAGMA foreign_keys=ON`) on connection initialization.
- Keep ORM models focused on metadata (`datasets`, `analysis_sessions`, `chat_messages`; a separate `query_executions` audit table remains deferred); persisted assistant artifacts are bounded JSON and large raw tabular payloads should not be stored.

---

## 5. Service and Repository Patterns

- **Repositories (`app/repositories/`):**
  - Encapsulate CRUD and query logic for one aggregate/table per repository class.
  - Accept a `Session` in `__init__` or method parameters; return ORM entities or typed domain records—never HTTP exceptions (`HTTPException`).
- **Services (`app/services/`):**
  - Coordinate repositories, analytical engines (`DuckDB`/`Pandas`), and the Gemini AI adapter.
  - Raise typed domain exceptions (e.g., `DatasetNotFoundError`, `UnsafeQueryError`, `AIServiceUnavailableError`) rather than HTTP status codes.
- **Analytics (`app/analytics/`):**
  - Isolate DuckDB connection setup, read-only SQL AST/statement validation, row/timeout caps, and Pandas profiling in dedicated pure or tightly scoped modules.

---

## 6. API Error Handling

- Define a hierarchy of domain exceptions in `app/core/exceptions.py`.
- Register global FastAPI exception handlers in `app/main.py` that translate domain exceptions, `RequestValidationError`, and unexpected `Exception` instances into the canonical JSON error envelope defined in [docs/api/README.md](../docs/api/README.md):
  ```json
  {
    "error": {
      "code": "DATASET_NOT_FOUND",
      "message": "Dataset was not found.",
      "details": null
    },
    "request_id": "..."
  }
  ```
- Never leak stack traces, internal filesystem paths, SQL strings containing sensitive parameters, or API keys in client-facing error payloads.

---

## 7. Database Migrations

- When persistent SQLite schemas stabilize beyond initial local prototyping, introduce **Alembic** under `backend/alembic/`.
- Rules once migrations are introduced:
  - Every ORM model change must include a reviewed Alembic revision script (auto-generated revisions must be manually inspected before committing).
  - Both `upgrade` and `downgrade` paths must be verified against a fresh SQLite database in tests or CI.
  - Never edit an already-released migration file; create a new forward migration.
  - Update [docs/architecture/README.md](../docs/architecture/README.md) or create an ADR in [docs/decisions/](../docs/decisions/README.md) for major schema redesigns.

---

## 8. Pytest Standards

- Organize tests to mirror `app/`:
  - `tests/unit/` — pure unit tests (SQL validator, Pandas profiler, prompt builder, schema parsing).
  - `tests/integration/` — FastAPI `TestClient` / `httpx.AsyncClient` tests with ephemeral SQLite & DuckDB storage.
- **Fixtures:** Use `tmp_path` for dataset files, SQLite DBs, and DuckDB workspaces so tests never mutate workspace files or leave state behind.
- **Mocking AI:** Replace the Gemini adapter via FastAPI dependency overrides or protocol fakes in automated tests; never make live paid network calls to Gemini during standard `pytest` runs.
- **Test Quality:** Assert status codes, exact error codes, and persisted state—not merely `"status_code == 200"`.
- **Naming:** `test_<unit>_<scenario>_<expected_outcome>`.
