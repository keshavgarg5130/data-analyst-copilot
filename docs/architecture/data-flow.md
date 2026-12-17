# Data Flow

> **Status:** Approved Target Design (Pre-Implementation). Flows below describe the planned runtime behavior across planned modules. See [docs/project/feature-status.md](../project/feature-status.md).

---

## 1. End-to-End Natural-Language Query Flow

```text
[User Question]
      │
      ▼
1. React UI (CopilotChatFeature)
      │  POST /api/v1/sessions/{session_id}/queries
      ▼
2. FastAPI Router (queries router)
      │  Validates QueryRequest DTO; generates/propagates request_id
      ▼
3. CopilotService & Agent Orchestrator
      │  Loads dataset schema/profile + bounded session history from SQLite
      │  Assembles prompt with delimited untrusted dataset metadata
      ▼
4. LLM Provider (GeminiProvider implementing LLMProvider)
      │  Requests next step (tool call or final structured answer)
      ▼
5. Tool Registry (Controlled Dispatch)
      │  Validates tool name & Pydantic input schema; checks iteration budget
      ▼
6. Analytics Services (SQLSafetyValidator + DuckDBRunner / Profiler)
      │  Parses SQL AST -> verifies read-only SELECT/WITH on dataset view
      ▼
7. DuckDB / Pandas Engine
      │  Executes query with QUERY_TIMEOUT_SECONDS & MAX_QUERY_ROWS + 1 cap
      │  Returns typed columns, rows, row_count, truncated flag
      ▼
8. Agent Orchestrator -> LLM Provider
      │  Receives bounded tool output; requests final insight & chart spec
      ▼
9. CopilotService -> SQLite Repositories
      │  Persists user message, assistant message, SQL, & QueryExecution record
      ▼
10. FastAPI -> React UI
      │  Returns QueryResponse JSON (answer, sql, columns, rows, chart_spec)
      ▼
[React Visualization: Answer Markdown + SQL Preview + Result Table + Chart]
```

### Step-by-Step Walkthrough

1. **User Question -> React:** The user submits a natural-language question in an active session. React enters a `loading` state, disables duplicate submission, and sends `POST /api/v1/sessions/{session_id}/queries` with an `AbortSignal`.
2. **React -> FastAPI:** FastAPI validates the JSON body via Pydantic (`QueryCreateRequest`), resolves the `session_id` and linked `dataset_id`, and delegates to `CopilotService`.
3. **FastAPI -> Agent Orchestrator:** The orchestrator fetches the dataset's cached schema/profile and the last `N` messages from SQLite (never loading raw uploaded files into the prompt), wrapping dataset identifiers and sample values inside explicit untrusted-data delimiters.
4. **Agent Orchestrator -> LLM Provider:** The orchestrator calls `LLMProvider.generate(...)` with the system prompt, tool declarations, and conversation context.
5. **LLM Provider -> Tool Registry:** When Gemini requests a tool (e.g., `run_readonly_sql`, `profile_column`, `sample_rows`, `recommend_chart`), the orchestrator passes the call to the [Tool Registry](../ai/tool-registry.md), which checks allowlist membership, Pydantic schema validity, and remaining iteration/token budget.
6. **Tool Registry -> Analytics Services:** For `run_readonly_sql`, `SQLSafetyValidator` inspects the SQL AST to ensure a single read-only `SELECT`/`WITH` query targeting only the session's registered dataset relation.
7. **Analytics Services -> DuckDB/Pandas:** `DuckDBRunner` executes the validated query in an isolated read-only execution context with memory/thread bounds, `QUERY_TIMEOUT_SECONDS`, and `LIMIT MAX_QUERY_ROWS + 1` (to set `truncated: true` accurately).
8. **DuckDB/Pandas -> LLM Response:** The bounded tool result (summarized/capped if needed) is returned to the orchestrator, which passes it back to Gemini to produce a grounded natural-language explanation and optional `ChartSpec`. If a SQL error occurs (e.g., invalid column), the orchestrator feeds the sanitized error back for at most one self-correction retry within the step budget.
9. **Persistence & API Response:** `CopilotService` commits the user message, assistant message, and `QueryExecution` audit record to SQLite and returns the structured `QueryResponse`.
10. **React Visualization:** React renders the assistant insight, collapsible SQL preview, paginated/scrollable result table (with a clear truncation badge when `truncated === true`), and chart component if `chart_spec` is present.

---

## 2. CSV / Parquet Upload & Processing Flow

```text
[User Selects CSV/Parquet File]
      │
      ▼
1. React DatasetUploader (client-side extension/size pre-check + upload progress)
      │  POST /api/v1/datasets (multipart/form-data)
      ▼
2. FastAPI Datasets Router
      │  Streams upload while enforcing MAX_UPLOAD_MB byte cap
      ▼
3. Upload Security & Storage Service
      │  Validates extension (.csv, .parquet) & MIME type
      │  Generates server UUID filename -> writes to UPLOAD_DIR/<uuid>.<ext>
      ▼
4. Analytics Ingestion & Profiler (DuckDB + Pandas)
      │  Parses file safely -> validates non-empty tabular structure
      │  Materializes DuckDB table/view (ds_<uuid_hex>) in DUCKDB_DIR
      │  Computes schema (column names, DuckDB types) & summary profile
      ▼
5. SQLite Metadata Repository (Transaction Commit)
      │  Inserts Dataset record (metadata, schema_json, profile_json, stats)
      ▼
6. FastAPI -> React
      │  Returns 201 Created with DatasetDetailResponse
      ▼
[React Dataset Workspace: Displays Schema, Stats, & Sample Preview]
```

### Failure Rollback Rules During Upload
- If file size exceeds `MAX_UPLOAD_MB`, streaming aborts immediately with `413 PAYLOAD_TOO_LARGE` and removes any partial temp file.
- If DuckDB/Pandas fails to parse the CSV/Parquet file (corrupt header, binary garbage, zero columns), the temporary upload file and any partial DuckDB table are deleted and the API returns `422 INVALID_DATASET_FILE`.
- If SQLite commit fails, the stored upload file and DuckDB relation are cleaned up so no orphaned files remain.

---

## 3. Direct SQL Inspection / Re-run Flow (FR-08)

1. User edits or inspects generated SQL in the React SQL drawer and clicks **Run SQL**.
2. React sends `POST /api/v1/sessions/{session_id}/sql` with `{ "sql": "..." }`.
3. FastAPI bypasses the LLM entirely and passes the SQL directly through `SQLSafetyValidator` -> `DuckDBRunner`.
4. `QueryExecution` is logged in SQLite with `source = "manual"`, and results render using the exact same `QueryResults` UI component.

---

## Related Documents

- [Architecture Overview](overview.md) | [System Design](system-design.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [API Contracts](../api/api-contracts.md) | [Security Specification](../engineering/security.md)
