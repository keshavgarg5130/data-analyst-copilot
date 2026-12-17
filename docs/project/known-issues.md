# Known Issues & Limitations

> **Governance Rule:** Update this file whenever a notable bug is discovered or fixed, or when a known architectural limitation affects users or contributors.

## Active Issues

*No known application bugs in the implemented Phase 1–3 scope.*

## Known Limitations (Implemented Scope)

- **CSV-Only Uploads (Phase 2):** Parquet uploads are currently rejected with `415 UNSUPPORTED_MEDIA_TYPE`; CSV-only ingestion was recorded in [ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md). Requirements `FR-01` and API docs describe the broader target scope.
- **No Dataset Sample-Row Preview UI (Phase 2):** Dataset detail returns schema metadata and profiling statistics; bounded `get_sample_rows` and analytics helper APIs exist for Copilot but the dataset page preview UI is deferred.
- **No Separate Query Execution Audit Table (Phase 3):** Assistant messages persist tool calls/results/artifacts, but direct `/sql` executions are not separately logged/persisted; the planned `query_executions` table is deferred.
- **Live Gemini Unverified (Phase 3):** Automated tests use `FakeLLMProvider`/mocked SDK and require no key. Without `GEMINI_API_KEY`, Copilot message requests fail explicitly with `501 AI_PROVIDER_NOT_CONFIGURED`. Live provider calls have not been verified.
- **Snapshotted Session Dataset Context:** Session dataset IDs are validated on create/update, but deleting a dataset does not currently remove its ID from existing session context; missing datasets then surface `DATASET_NOT_FOUND`/authorization errors during tool or SQL use.
- **Synchronous Ingestion & Copilot Turns:** CSV parsing/profiling/materialization and Copilot turns run synchronously in worker threads; very large files within limits or slow LLM calls can take noticeable time and no background job queue exists yet.
- **No Migrations Yet:** `datasets`, `analysis_sessions`, and `chat_messages` tables are created via SQLAlchemy `create_all`; Alembic must be introduced before non-trivial schema evolution.

## Known Architectural / Environment Constraints (Design Baseline)

- **Single-Node SQLite Concurrency:** SQLite is suited for local and single-instance deployments; high-concurrency multi-worker writes will require WAL mode tuning or migrating metadata persistence in a future milestone (to be captured in an ADR if changed).
- **In-Memory / Local File Analytical Scope:** DuckDB queries run against locally staged dataset files with enforced row and timeout caps; datasets larger than configured memory/timeout bounds require future chunked/async execution support.
- **Docker Compose Unverified:** Container manifests exist but `docker compose up --build` has not been executed.

## Resolved Issues

*None recorded yet.*
