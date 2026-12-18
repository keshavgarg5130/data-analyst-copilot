# 0007: Phase 3 Copilot Orchestration, Session Context & SQL Guardrails

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Engineering

## Context

Phase 3 introduces persistent analysis sessions/messages, natural-language Copilot turns backed by Google Gemini function calling, structured analytical helpers, and direct session-scoped SQL execution. The LLM and user-supplied SQL are untrusted inputs, session context may include multiple datasets, and tests must run offline without live Gemini calls.

## Decision

- **Session model:** `analysis_sessions` stores `dataset_ids` as a JSON list (up to 10 unique, validated dataset IDs); `chat_messages` stores user/assistant content plus bounded JSON tool-call/result/table/chart/note artifacts. A separate `query_executions` audit table/log is deferred; direct `/sql` execution is stateless.
- **Bounded orchestration:** `CopilotOrchestrator` runs up to `MAX_AGENT_STEPS` provider calls and `MAX_TOOL_CALLS` tool invocations using provider-neutral `LLMProvider` messages/tools. History includes the last `MAX_CONTEXT_MESSAGES` persisted user/assistant messages. Tool arguments/results are bounded (oversized persisted arguments become a truncation preview; tool output is compacted to `MAX_TOOL_OUTPUT_CHARS`).
- **Tool allowlist:** `ToolRegistry` exposes 8 read-only tools (`get_dataset_schema`, `get_dataset_profile`, `get_sample_rows`, `aggregate_data`, `compare_datasets`, `execute_readonly_sql`, `detect_anomalies`, `generate_chart_data`), each with strict Pydantic input schemas and session-scoped dataset authorization.
- **SQL guardrails:** `validate_readonly_sql` uses SQLGlot to allow one `SELECT`/`WITH`/set-operation statement over allowlisted relations/CTEs while rejecting DDL/DML, placeholders in raw SQL, external I/O functions, and unauthorized relations. Execution uses a read-only DuckDB connection with `enable_external_access=False`, `memory_limit=512MB`, `threads=2`, timer-based `connection.interrupt()` timeout, and `MAX_QUERY_ROWS + 1` fetch for truncation detection.
- **AI provider:** `GeminiProvider` adapts `google-genai` with temperature `0.1`, timeout/retry/error mapping, and normalized tool calls; missing `GEMINI_API_KEY` fails explicitly with `501 AI_PROVIDER_NOT_CONFIGURED`. `FakeLLMProvider`/mocked SDK enable deterministic offline tests.
- **Multi-dataset tool context (amended 2026-12-18):** the system prompt describes every attached dataset, and Copilot tools no longer fall back to the first dataset when `dataset_id` is omitted in a multi-dataset session (`DATASET_ID_REQUIRED`). The fallback made the Copilot analyze only the first selected CSV.
- **Direct session SQL:** `POST /api/v1/sessions/{session_id}/sql` executes only against datasets authorized in session context (explicit `dataset_id` must be in context; omitted uses the first session dataset; none yields `422 NO_DATASET_CONTEXT`).

## Alternatives Considered

- **Let the model emit one JSON SQL payload:** Less flexible than function calling for iterative schema inspection, structured aggregates, anomaly/chart tools, and error correction.
- **Persist every query execution in SQLite now:** Adds an audit schema and migration surface before query-history UX exists; embedded assistant artifacts cover Copilot activity, while direct SQL audit can be added later.
- **Grant SQL over all session datasets:** Multi-relation SQL would broaden relation allowlisting and error surfaces; tools currently bind each query to one dataset while `compare_datasets` handles structured cross-dataset comparison.
- **Use live Gemini in tests:** Non-deterministic, network-dependent, and quota-consuming; provider abstraction with scripted fakes keeps tests offline.

## Consequences

### Positive
- Grounded, bounded, provider-neutral Copilot workflow testable offline.
- Read-only SQL cannot access host files/network or unapproved tables under normal DuckDB execution.
- Multi-dataset sessions and comparison/chart/anomaly helpers are available without arbitrary joins.

### Negative / Trade-offs
- Live Gemini calls and Docker Compose runtime remain unverified until configured/run.
- Direct SQL executions are not persisted as separate audit records.
- Deleting a dataset can leave stale IDs in session context until the user updates it.
- Concurrent requests using the same SQLite database/DuckDB file rely on local single-node deployment assumptions.

## Future Reconsideration Conditions

- When live Gemini integration is validated or provider/model changes are introduced.
- When query-history/audit requirements require a `query_executions` table or async execution.
- When arbitrary cross-dataset SQL joins or per-user authorization become requirements.
