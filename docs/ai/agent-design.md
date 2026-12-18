# AI Agent Design

> **Status:** **Implemented (2026-12-18)** in `backend/app/ai/` and `backend/app/analytics/sql_safety.py` / `sql_runner.py`. Differences from the original design are listed in §6. Follows [AGENTS.md](../../AGENTS.md#11-ai-integration-principles), [ADR-0003](../decisions/0003-gemini-provider-abstraction.md) and [ADR-0005](../decisions/0005-controlled-tool-execution.md).

---

## 1. Design Philosophy

The Data Analyst Copilot AI layer is a **bounded, tool-using analytical orchestrator**, not an autonomous open-ended agent:
- Every reasoning cycle operates within strict step, token, row, and time budgets.
- The LLM never receives direct database connections, shell access, or filesystem privileges; it interacts exclusively through the typed [Tool Registry](tool-registry.md).
- All analytical claims in the final response must be grounded in observed tool results from DuckDB/Pandas.

---

## 2. Agent Orchestration Loop

```text
User Question + Session Context
        │
        ▼
[1. Assemble Bounded Context]
        │  (System prompt + dataset schema/profile + last N messages)
        ▼
[2. Call LLMProvider.generate(messages, tools)] ◄──────────────┐
        │                                                       │
        ├──▶ Tool Call(s) requested?                            │
        │       ├─ No ──▶ [Validate Final Structured Response]  │
        │       └─ Yes ─▶ [Check step_count < MAX_AGENT_STEPS]  │
        │                      │                                │
        │                      ▼                                │
        │                 [ToolRegistry.execute(name, args)]    │
        │                      │ (Pydantic validate + sandbox)  │
        │                      ▼                                │
        │                 [Truncate/Summarize Tool Output] ─────┘
        │
        ▼
[3. Return Grounded CopilotResult (answer, sql, data, chart_spec)]
```

### Provider Abstraction (`LLMProvider`)
Located in `backend/app/ai/providers/`:
- `LLMProvider` (`Protocol`) defines `generate(messages, tools, response_schema, timeout_s) -> ProviderResponse`.
- `GeminiProvider` adapts the official Google Gemini SDK (`GEMINI_API_KEY`, `GEMINI_MODEL`), mapping provider responses into normalized internal types (`ToolCall`, `StructuredAnswer`, `TokenUsage`).
- Test suites substitute a deterministic `FakeLLMProvider` without altering orchestration logic ([ADR-0003](../decisions/0003-gemini-provider-abstraction.md)).

---

## 3. Context Management & Prompt Injection Defense

1. **Schema-First Minimal Context:** Prompts include dataset table alias (e.g., `ds_<uuid_hex>`), column names, DuckDB types, row counts, and precomputed summary statistics—never unbounded raw dataset dumps.
2. **Sliding Conversation Window:** Only the most recent `MAX_CONTEXT_MESSAGES` (default `10`) turns of the session plus the active query summary are sent per turn to control latency and token cost.
3. **Untrusted Data Delimiting:** Dataset filenames, column headers, and sampled cell values are wrapped inside explicit XML-style data tags (e.g., `<untrusted_dataset_metadata>...</untrusted_dataset_metadata>`) with system instructions explicitly forbidding instruction execution from inside data tags.
4. **Prompt Versioning:** Every prompt template carries a semantic `prompt_version` string logged alongside model ID, latency, and token usage.

---

## 4. Execution Limits & Budgets

| Control | Default Target | Purpose |
| :--- | :--- | :--- |
| **Max Agent Iterations** | `5` tool-calling turns per user question | Prevents infinite tool loops and runaway token spend |
| **Max SQL Retries** | `1` self-correction attempt on SQL syntax/column error | Recovers from minor column typos without looping |
| **LLM Request Timeout** | `30s` per provider call | Prevents hung worker threads on Gemini API stalls |
| **Provider Transient Retries** | Up to `2` retries with exponential backoff (`429`, `5xx`) | Smooths transient upstream Gemini errors |
| **Analytical Query Timeout** | `QUERY_TIMEOUT_SECONDS` (default `15s`) | Bounds DuckDB CPU time per query |
| **Result Row Cap** | `MAX_QUERY_ROWS` (default `1000`) | Prevents memory exhaustion and huge payloads |
| **Tool Output Context Cap** | Max `20` preview rows passed back into LLM context | Keeps LLM context clean; full bounded rows (`<= MAX_QUERY_ROWS`) go directly to the API response |

---

## 5. Failure Handling

| Failure Mode | Orchestrator Behavior | API Outcome |
| :--- | :--- | :--- |
| **Invalid Tool Name / Malformed Args** | Reject at `ToolRegistry`; return validation error string to LLM (if budget remains) or fail explicitly. | `502 AI_INVALID_OUTPUT` if unrecoverable |
| **Unsafe SQL Generated** | `SQLSafetyValidator` blocks query before DuckDB runs; do **not** retry unsafe intent indefinitely; log audit record as `rejected`. | `422 UNSAFE_QUERY` or safe refusal explanation |
| **DuckDB Syntax / Column Error** | Sanitize error message (no internal paths) and allow `1` LLM correction step; if still failing, return structured failure. | `400 QUERY_EXECUTION_ERROR` |
| **DuckDB Timeout** | Interrupt DuckDB execution at `QUERY_TIMEOUT_SECONDS`; log execution as `timed_out`. | `504 QUERY_TIMEOUT` |
| **Gemini Rate Limit / Outage** | Bounded retries on `429`/`5xx`; never fabricate answers or fallback SQL. | `429 AI_RATE_LIMITED` or `502 AI_PROVIDER_ERROR` |
| **Max Iterations Exceeded** | Stop loop cleanly and return explicit incomplete-analysis error without executing unverified queries. | `502 AI_STEP_LIMIT_EXCEEDED` |

---

## 6. Implementation Notes (as built)

- **Modules:** `ai/providers/gemini.py` (`GeminiProvider`, `google-genai`, manual function calling with automatic calling disabled), `ai/providers/factory.py` (Gemini only when a non-placeholder `GEMINI_API_KEY` is set, else `501`), `ai/tools/registry.py`, `ai/agent/orchestrator.py`, `ai/agent/prompts.py` (`PROMPT_VERSION = "copilot-v1"`).
- **Multi-dataset scope:** the context lists every dataset selected in the session; tools take a `dataset_id` (rejected unless selected) and `run_readonly_sql` may join any of the session's tables (`ds_<uuid_hex>`).
- **Gemini thought signatures:** the provider's native model content is replayed verbatim on later turns (`provider_payload`) so multi-turn tool use keeps provider metadata.
- **Budgets:** `MAX_AGENT_STEPS` model turns (the final turn is sent **without tools** to force an answer), `MAX_TOOL_CALLS` tool executions, `MAX_TOOL_OUTPUT_CHARS` per tool result, `MAX_PREVIEW_ROWS` rows shown to the model, `MAX_CONTEXT_MESSAGES` history messages (prior SQL appended to assistant turns).
- **Errors:** tool failures (validation, unsafe SQL, DuckDB errors, timeouts) are returned to the model as `{"error": ...}` so it can self-correct within the budget, instead of a dedicated SQL-retry counter. API errors: `501 AI_PROVIDER_NOT_CONFIGURED`, `429 AI_RATE_LIMITED`, `502 AI_PROVIDER_ERROR`, `502 AI_INVALID_OUTPUT`, `502 AI_STEP_LIMIT_EXCEEDED`.
- **Persistence:** successful turns are stored in `analysis_messages` (result rows capped at 200). Failed turns are not stored.
- **Not yet implemented:** `query_executions` audit table, structured (schema-constrained) final answers, token budgets.

## Related Documents

- [Tool Registry](tool-registry.md) — Exact schemas and permissions for every callable tool
- [Data Flow](../architecture/data-flow.md) — Sequence of agent orchestration within a user request
- [Security Specification](../engineering/security.md) — SQL guardrails and prompt injection mitigations
- [ADR-0003: Gemini Provider Abstraction](../decisions/0003-gemini-provider-abstraction.md)
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
