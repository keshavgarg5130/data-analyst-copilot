# 0005: Controlled Tool Execution for AI Orchestration

- **Status:** Accepted (Implemented in Phase 3; see [ADR-0007](0007-phase-3-copilot-session-sql-guardrails.md) for deferred query-execution audit table)
- **Date:** 2026-12-17
- **Deciders:** Project Owner, Architecture Team

## Context

Allowing an LLM to generate arbitrary Python code or unrestricted SQL against a host environment introduces severe security risks (arbitrary file read/write, remote code execution, DDL/DML corruption, runaway resource usage, and prompt-injection escalation via uploaded CSV contents).

## Decision

Restrict the AI orchestrator to an explicit, static **Tool Registry** ([Tool Registry](../ai/tool-registry.md)) with Pydantic-validated inputs, server-injected dataset scope, read-only SQL AST validation (`SELECT` / `WITH` only), bounded iterations (`MAX_AGENT_STEPS`), row limits (`MAX_QUERY_ROWS`), and query timeouts (`QUERY_TIMEOUT_SECONDS`). Arbitrary code execution (`exec`, `eval`, unvalidated Pandas execution) is prohibited. See [AI Agent Design](../ai/agent-design.md) and [Security Specification](../engineering/security.md).

## Alternatives Considered

- **LLM-generated Python/Pandas sandbox (e.g., `exec()` in container):** Rejected for MVP due to large attack surface, complex OS-level sandboxing requirements, and non-deterministic failure modes.
- **Unrestricted DuckDB SQL execution:** Rejected because DuckDB natively supports `COPY`, `ATTACH`, `INSTALL`, `LOAD`, and `read_csv()` on arbitrary filesystem paths.

## Consequences

### Positive
- Strong defense-in-depth against prompt injection, data exfiltration, and host filesystem tampering.
- Deterministic, schema-validated tool contracts that are straightforward to unit-test.
- Tool call arguments/summaries and results are persisted on assistant messages (bounded). A separate `query_executions` audit table/log for every SQL execution remains deferred per [ADR-0007](0007-phase-3-copilot-session-sql-guardrails.md).

### Negative / Trade-offs
- Advanced statistical or ML workflows not expressible in read-only DuckDB SQL (e.g., clustering, custom Python forecasting) are unsupported until dedicated, parameterized analytical tools are explicitly added to the registry.

## Future Reconsideration Conditions

- Product requirements demand statistical/ML routines beyond SQL (e.g., regression, anomaly detection), which should first be added as narrow typed tools in `ToolRegistry`, or—only if arbitrary scripting is required—isolated in an ephemeral OS/container sandbox (e.g., microVM/gVisor) covered by a superseding ADR.
