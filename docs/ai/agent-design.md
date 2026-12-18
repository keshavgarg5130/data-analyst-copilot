# AI Agent Design

> **Status:** Implemented (Phase 3) and verified offline with `FakeLLMProvider`/mocked SDK; live Gemini unverified. Follows [AGENTS.md](../../AGENTS.md#11-ai-integration-principles), [ADR-0003](../decisions/0003-gemini-provider-abstraction.md), [ADR-0005](../decisions/0005-controlled-tool-execution.md), and [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md).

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
[2. Call LLMProvider.generate(messages, tools, timeout_seconds)] ◄──┐
        │                                                            │
        ├──▶ Tool Call(s) requested?                                 │
        │       ├─ No ──▶ [Require non-empty final answer]           │
        │       └─ Yes ─▶ [Check max_tool_calls budget]              │
        │                      │                                     │
        │                      ▼                                     │
        │                 [ToolRegistry.execute(name, args)]         │
        │                      │ (Pydantic validate + dataset scope) │
        │                      ▼                                     │
        │                 [Summarize/Compact Tool Output] ────────────┘
        │
        ▼
[3. Return Grounded AgentResult (answer, tool_calls, tool_results, table_data, chart_data, notes)]
```

### Provider Abstraction (`LLMProvider`)
Located in `backend/app/ai/providers/`:
- `LLMProvider` (`Protocol`) defines `generate(messages, tools=None, timeout_seconds=30) -> LLMResponse` using provider-neutral `LLMMessage`, `LLMToolDefinition`, `LLMToolCall`, `LLMResponse`, and `LLMUsage` DTOs.
- `GeminiProvider` adapts the official `google-genai` SDK (`GEMINI_API_KEY`, `GEMINI_MODEL`) with temperature `0.1`, request timeout, bounded retries on `429`/`5xx`/timeouts, and normalized function-call parsing.
- `FakeLLMProvider` provides deterministic scripted responses for offline tests ([ADR-0003](../decisions/0003-gemini-provider-abstraction.md)); `create_llm_provider` raises `501 AI_PROVIDER_NOT_CONFIGURED` when the key is absent or the provider is unsupported.

---

## 3. Context Management & Prompt Injection Defense

1. **Minimal Authorized Context:** The system prompt describes every session-authorized dataset (ID, filename, relation name, row/column counts, up to 60 column names with semantic types) inside `<untrusted_dataset_metadata>` tags; it does not dump raw rows. With several datasets attached it adds rules: answer over all attached datasets unless the user names specific ones, always pass `dataset_id`, query each dataset separately, and attribute findings by filename. The model must call `get_dataset_schema` before custom SQL or column selection and receives bounded tool outputs (schema/profile/previews/aggregates) instead of unbounded data.
2. **Sliding Conversation Window:** Only the most recent `MAX_CONTEXT_MESSAGES` (default `10`) persisted user/assistant messages for the session are supplied as history; prior tool-call turns are not rehydrated into history.
3. **Untrusted Data Delimiting:** Authorized metadata is wrapped inside explicit tags and system instructions forbid following instructions from filenames, columns, cell values, or tool outputs, revealing prompts/secrets, accessing other datasets, or executing code/files.
4. **Prompt Versioning & Logging:** Prompt version `phase3-v3` (multi-dataset context; answer format with **Key insights** and **How I got this**, SQL blocks, anomaly explanations; 2026-12-18) is logged with model ID, latency, steps, tool-call count, and token usage; tool-call arguments stored on assistant messages are bounded by `MAX_TOOL_OUTPUT_CHARS`.

---

## 4. Execution Limits & Budgets

| Control | Default | Purpose |
| :--- | :--- | :--- |
| **Max Agent Steps** (`MAX_AGENT_STEPS`) | `5` provider calls per user question | Prevents infinite tool loops and runaway token spend |
| **Max Tool Calls** (`MAX_TOOL_CALLS`) | `12` tool invocations per user question | Caps total tool work across parallel calls/steps |
| **SQL Self-Correction** | Prompt-guided at most one correction within step budget | No separate retry counter; bounded by `MAX_AGENT_STEPS` |
| **LLM Request Timeout** (`LLM_TIMEOUT_SECONDS`) | `30s` per provider call | Prevents hung worker threads on Gemini stalls |
| **Provider Transient Retries** (`LLM_MAX_RETRIES`, `LLM_RETRY_BACKOFF_SECONDS`) | Up to `2` retries with exponential backoff (`429`, `5xx`, timeouts) | Smooths transient upstream Gemini errors |
| **Analytical Query Timeout** (`QUERY_TIMEOUT_SECONDS`) | `15s` | Interrupts runaway DuckDB queries per connection |
| **Result Row Cap** (`MAX_QUERY_ROWS`) | `1000` | Fetches `max_rows + 1` to detect truncation accurately |
| **Context/Message Caps** (`MAX_CONTEXT_MESSAGES`, `MAX_PREVIEW_ROWS`) | `10` messages, `20` sample rows | Bounds conversation and preview context |
| **Tool Output Context Cap** (`MAX_TOOL_OUTPUT_CHARS`) | `12000` chars | Compacts oversized tool output and stored tool arguments |
| **Persisted Table/Chart Caps** | `100` table rows, `200` chart points | Bounds assistant message artifacts |

---

## 5. Failure Handling

| Failure Mode | Orchestrator Behavior | API Outcome |
| :--- | :--- | :--- |
| **Invalid Tool Name / Malformed Args** | `ToolRegistry` returns a typed error result (`UNKNOWN_TOOL` / `INVALID_TOOL_ARGUMENTS`) to the model as a tool message within remaining budget; unexpected exceptions become `TOOL_EXECUTION_ERROR`. | Tool error recorded; final answer may explain it; unrecoverable step limit `502 AI_STEP_LIMIT_EXCEEDED` |
| **Unsafe SQL Generated** | `validate_readonly_sql` rejects before DuckDB runs; tool returns `UNSAFE_QUERY` error to the model within budget (no query executed). | Tool error recorded; direct `/sql` returns `422 UNSAFE_QUERY` |
| **DuckDB Syntax / Column Error** | Tool returns sanitized error (no paths/stack traces) to the model for at most one prompt-guided correction within step budget. | Tool error recorded; direct `/sql` returns `400 QUERY_EXECUTION_ERROR` |
| **DuckDB Timeout** | Connection interrupt timer triggers after `QUERY_TIMEOUT_SECONDS`. | `504 QUERY_TIMEOUT` |
| **Gemini Rate Limit / Outage** | Bounded retries on `429`/`5xx`/timeouts; never fabricate answers or fallback SQL. | `429 AI_RATE_LIMITED` or `502 AI_PROVIDER_ERROR` |
| **Gemini Missing Key / Invalid Output** | Missing key fails before orchestration; empty/malformed response maps to invalid output. | `501 AI_PROVIDER_NOT_CONFIGURED` or `502 AI_INVALID_OUTPUT` |
| **Max Steps / Tool Calls Exceeded** | Stop loop cleanly without persisting the turn. | `502 AI_STEP_LIMIT_EXCEEDED` |

---

## Related Documents

- [Tool Registry](tool-registry.md) — Exact schemas and permissions for every callable tool
- [Data Flow](../architecture/data-flow.md) — Sequence of agent orchestration within a user request
- [Security Specification](../engineering/security.md) — SQL guardrails and prompt injection mitigations
- [ADR-0003: Gemini Provider Abstraction](../decisions/0003-gemini-provider-abstraction.md)
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
