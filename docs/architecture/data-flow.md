# Data Flow

> **Status:** Implemented and verified offline for Phases 1–3 (CSV dataset upload/profile flow and Copilot/direct SQL flows use `FakeLLMProvider`/mocked SDK in tests). Live Gemini calls and Docker Compose runtime remain unverified. See [docs/project/feature-status.md](../project/feature-status.md).

---

## 1. End-to-End Natural-Language Copilot Flow (Implemented — Phase 3, Offline-Verified)

```text
[User Question]
      │
      ▼
1. React AnalysisWorkspace / useCopilotSessions
      │  POST /api/v1/sessions/{session_id}/messages
      │  { content, dataset_ids? } with AbortSignal
      ▼
2. FastAPI Sessions Router -> CopilotService
      │  Validates body (content 1–4000 chars, optional dataset_ids <= 10)
      │  Loads session (404 SESSION_NOT_FOUND) and effective authorized dataset_ids
      │  Validates any override dataset IDs (404 DATASET_NOT_FOUND)
      │  Loads last MAX_CONTEXT_MESSAGES persisted user/assistant messages
      ▼
3. CopilotOrchestrator (bounded loop)
      │  Builds system prompt with <untrusted_dataset_metadata> dataset IDs
      │  Passes provider-neutral tool definitions (8 tools)
      ▼
4. LLMProvider (GeminiProvider in production; FakeLLMProvider in tests)
      │  generate(messages, tools, timeout_seconds)
      │  Returns normalized content and/or LLMToolCall list
      │  Missing GEMINI_API_KEY -> 501 AI_PROVIDER_NOT_CONFIGURED
      ▼
5. Loop while tool calls are requested (budgets: MAX_AGENT_STEPS, MAX_TOOL_CALLS)
      │  ToolRegistry.execute(name, arguments, ToolContext)
      │  Validates strict Pydantic args + dataset authorization/context
      │  Returns ToolExecutionResult (success output or typed error result)
      │  Compacts output to MAX_TOOL_OUTPUT_CHARS and appends tool message
      │  Extracts bounded chart_data (<=200 pts), table_data (<=100 rows), notes
      ▼
6. Analytical Tools / Read-Only SQL Guardrails (for SQL tool)
      │  validate_readonly_sql: SQLGlot single SELECT/WITH/set-op,
      │  allowlisted relation/CTEs only, blocked DDL/DML/external I/O functions
      │  run_readonly_query: read-only DuckDB, external access disabled,
      │  512MB/2 threads, interrupt timeout, MAX_QUERY_ROWS + 1 fetch
      ▼
7. Final model answer (no tool calls)
      │  Must be non-empty else 502 AI_INVALID_OUTPUT
      │  Exceeding budgets -> 502 AI_STEP_LIMIT_EXCEEDED
      ▼
8. CopilotService -> SQLite Repositories (single commit)
      │  Persists user + assistant messages atomically with content,
      │  bounded tool_calls/tool_results, table_data, chart_data, notes;
      │  updates session.updated_at and dataset_ids when overridden
      │  (separate query_executions audit logging is deferred)
      ▼
9. FastAPI -> React UI
      │  200 OK MessageExchangeResponse { session, user_message, assistant_message }
      ▼
[React UI: Answer text + tool activity chips + result table + chart + assumptions/limitations]
```

### Failure & Retry Notes

- Provider transient failures (`429`, `5xx`, timeouts) retry up to `LLM_MAX_RETRIES` with exponential backoff (`LLM_RETRY_BACKOFF_SECONDS`); final `429` maps to `429 AI_RATE_LIMITED`, other provider failures to `502 AI_PROVIDER_ERROR`.
- Tool validation/validation errors are returned to the model as tool results within budget rather than throwing; the model can correct arguments/SQL and continue. The prompt guides at most one SQL correction; there is no separate SQL retry counter.
- If orchestration raises before persistence, no user/assistant message is committed. Frontend preserves the draft and surfaces error/retry (including missing-key guidance for `AI_PROVIDER_NOT_CONFIGURED`).
- `GET /api/v1/sessions/{id}` returns persisted messages/artifacts; the UI renders tool activity and latest generated SQL from assistant tool-call arguments.

---

## 2. CSV Upload & Processing Flow (Implemented — Phase 2, CSV-Only)

```text
[User Selects CSV File]
      │
      ▼
1. React Datasets page UploadPanel (accepts several .csv files; up to 3 concurrent uploads with progress)
      │  POST /api/v1/datasets (multipart/form-data)
      ▼
2. FastAPI Datasets Router
      │  Streams upload chunks while enforcing MAX_UPLOAD_MB byte cap
      ▼
3. DatasetService (Upload + Storage)
      │  Requires .csv display filename (sanitized; path stripped)
      │  Writes temporary file, generates dataset UUID -> UPLOAD_DIR/<uuid>.csv
      ▼
4. CSV Ingestion (worker thread)
      │  Rejects NUL/control chars, decodes UTF-8/BOM/CP1252/Latin-1
      │  Sniffs delimiter (, ; tab |), validates non-empty/unique headers & row widths
      │  Enforces MAX_DATASET_ROWS and MAX_DATASET_COLUMNS
      │  Writes normalized UTF-8 CSV and returns parsed DataFrame
      ▼
5. Pandas Profiler (worker thread)
      │  Computes schema (dtype + semantic type) and per-column summary profile
      │  (missing counts/%, unique counts, numeric stats, top categorical values,
      │   date-like detection, duplicate row count)
      ▼
6. DuckDB Store (worker thread)
      │  Materializes ds_<uuid_hex> table into DUCKDB_DIR/analytics.duckdb
      ▼
7. SQLite Metadata Repository (Transaction Commit)
      │  Inserts Dataset record (metadata, columns JSON, profile JSON)
      ▼
8. FastAPI -> React
      │  Returns 201 Created with DatasetDetailResponse
      ▼
[React Dataset Workspace: Displays Dataset List + Schema/Profile Inspector]
```

### Failure Rollback Rules During Upload
- If file size exceeds `MAX_UPLOAD_MB`, streaming aborts immediately with `413 PAYLOAD_TOO_LARGE`; the partial temp file is removed.
- If ingestion fails (NUL/control chars, unsupported encoding, malformed/ragged CSV, empty/duplicate header, empty file, row/column limit), the API returns `422 INVALID_DATASET_FILE` and leaves no stored file, DuckDB table, or SQLite row.
- For non-`.csv` filenames (including `.parquet`), the API returns `415 UNSUPPORTED_MEDIA_TYPE` without storing anything (see [ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)).
- If DuckDB materialization or SQLite commit fails, the stored upload file and any created DuckDB table are cleaned up so no orphaned artifacts remain.
- On `DELETE /api/v1/datasets/{dataset_id}`, the DuckDB table, stored file, and SQLite row are removed together. Existing session `dataset_ids` are not rewritten (documented limitation).

---

## 3. Direct SQL Inspection / Re-run Flow (Implemented — Phase 3)

1. The Copilot UI extracts generated `arguments.sql` from the latest tool call and offers **Edit in SQL runner** (prefills the session's SQL editor). Users can also write/edit SQL directly.
2. React sends `POST /api/v1/sessions/{session_id}/sql` with `{ "sql": "...", "dataset_id"?: "..." }`.
3. FastAPI `CopilotService` checks the session exists (`404 SESSION_NOT_FOUND`), requires explicit `dataset_id` or falls back to the first session dataset (`422 NO_DATASET_CONTEXT` if none), and rejects datasets outside session context (`403 DATASET_NOT_AUTHORIZED`).
4. The request bypasses the LLM and calls `AnalyticsService.execute_readonly_sql` -> `validate_readonly_sql` -> `run_readonly_query`.
5. The API returns `{ session_id, dataset_id, sql, columns, rows, row_count, truncated, duration_ms, assumptions }`. Direct SQL execution is not separately persisted to SQLite.
6. React renders the result in the SQL runner using the bounded result table and truncation notice.

---

## Related Documents

- [Architecture Overview](overview.md) | [System Design](system-design.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [API Contracts](../api/api-contracts.md) | [Security Specification](../engineering/security.md)
