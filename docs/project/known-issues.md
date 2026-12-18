# Known Issues & Limitations

> **Governance Rule:** Update this file whenever a notable bug is discovered or fixed, or when a known architectural limitation affects users or contributors.

## Active Issues

*No known application bugs in the implemented Phase 1–3 scope.*

## Known Limitations (Implemented Scope)

- **CSV-Only Uploads (Phase 2):** Parquet uploads are currently rejected with `415 UNSUPPORTED_MEDIA_TYPE`; CSV-only ingestion was recorded in [ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md). Requirements `FR-01` and API docs describe the broader target scope.
- ~~**No Dataset Sample-Row Preview UI (Phase 2):**~~ Resolved 2026-12-18: the Datasets page shows the first 10 rows via `GET /api/v1/datasets/{id}/sample`.
- **Copilot charts with truncated tool arguments cannot be pinned:** pinning rebuilds the chart spec from the persisted `generate_chart_data` arguments; when those were bounded by `MAX_TOOL_OUTPUT_CHARS` (stored as `_truncated`), no pin action is offered rather than pinning an approximate chart.
- **No Separate Query Execution Audit Table (Phase 3):** Assistant messages persist tool calls/results/artifacts, but direct `/sql` executions are not separately logged/persisted; the planned `query_executions` table is deferred.
- **Live Gemini Unverified (Phase 3):** Automated tests use `FakeLLMProvider`/mocked SDK and require no key. Without `GEMINI_API_KEY`, Copilot message requests fail explicitly with `501 AI_PROVIDER_NOT_CONFIGURED`. Live provider calls have not been verified.
- **Snapshotted Session Dataset Context:** Session dataset IDs are validated on create/update, but deleting a dataset does not currently remove its ID from existing session context; missing datasets then surface `DATASET_NOT_FOUND`/authorization errors during tool or SQL use.
- **Synchronous Ingestion & Copilot Turns:** CSV parsing/profiling/materialization and Copilot turns run synchronously in worker threads; very large files within limits or slow LLM calls can take noticeable time and no background job queue exists yet.
- **No Migrations Yet:** `datasets`, `analysis_sessions`, and `chat_messages` tables are created via SQLAlchemy `create_all`; Alembic must be introduced before non-trivial schema evolution.

- **No Cross-Dataset SQL Joins in the Copilot:** per [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md) each SQL query is bound to one dataset; cross-file questions must use `compare_datasets`. In a live check, a ROAS question needing a join of two files hit `502 AI_STEP_LIMIT_EXCEEDED` after the join was rejected; single-dataset questions answered correctly.
- **Multi-dataset turns use more tool calls:** analyzing several datasets runs tools per dataset; very broad questions over many datasets can reach `MAX_TOOL_CALLS` (default 12) or `MAX_AGENT_STEPS`.
- **Workspace Selection & Pinned Charts Are Per-Browser:** stored in `localStorage` (`dac.selection`, `dac.pinnedCharts`); see [ADR-0008](../decisions/0008-multi-page-workspace-on-phase-3.md).
- **Chart Limits:** charts are capped at 50 groups/points (backend limit); no ratio (e.g. ROAS) aggregation in the chart builder.

## Known Architectural / Environment Constraints (Design Baseline)

- **Single-Node SQLite Concurrency:** SQLite is suited for local and single-instance deployments; high-concurrency multi-worker writes will require WAL mode tuning or migrating metadata persistence in a future milestone (to be captured in an ADR if changed).
- **In-Memory / Local File Analytical Scope:** DuckDB queries run against locally staged dataset files with enforced row and timeout caps; datasets larger than configured memory/timeout bounds require future chunked/async execution support.
- **Docker Compose Unverified:** Container manifests exist but `docker compose up --build` has not been executed.

## Resolved Issues

- **Step limit ended without an answer:** when `MAX_AGENT_STEPS`/`MAX_TOOL_CALLS` is exhausted after at least one successful tool call, the orchestrator now makes one tool-free final call over the gathered results and adds a limitation note; `502 AI_STEP_LIMIT_EXCEEDED` remains only when no tool succeeded.
- **AI answers rendered as raw Markdown:** assistant messages now use a safe built-in Markdown renderer (no HTML injection).
- **Copilot analyzed only the first of several selected datasets:** the system prompt listed bare dataset IDs with the first marked active, and tools silently defaulted to the first dataset when `dataset_id` was omitted. The prompt (`phase3-v2`) now describes every attached dataset and asks for analysis across all of them; tools require an explicit `dataset_id` when several are attached. The Copilot page also flags when the open session's datasets differ from the workspace selection.
- **Date-grain buckets returned as timestamps on DuckDB 1.5:** `DATE_TRUNC` over `TIMESTAMP` returned `2026-01-01T00:00:00`, failing two analytics tests; buckets are now `CAST(... AS DATE)`.
- **mypy failed on Python ≥3.10 dependencies:** `python_version = "3.9"` made mypy parse installed pydantic (3.10+ syntax) as invalid; the pin was removed (3.9 syntax is still enforced by ruff `target-version = "py39"`).

*None recorded yet.*
