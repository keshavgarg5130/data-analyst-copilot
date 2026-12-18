# Architecture Decision Records (ADRs)

All significant architectural, data-model, AI-safety, and tooling decisions must be recorded in this directory per [AGENTS.md](../../AGENTS.md#12-documentation-maintenance-rules-governance).

## Naming & Lifecycle

- File format: `NNNN-short-kebab-title.md` (e.g., `0001-dual-sqlite-duckdb-storage.md`).
- Template: [0000-adr-template.md](0000-adr-template.md).
- Statuses: `Proposed` | `Accepted` | `Superseded by NNNN` | `Deprecated`.
- Never delete historical ADRs; supersede them with a new numbered ADR.

## Decision Index

| ID | Title | Status | Date |
| :--- | :--- | :--- | :--- |
| `0000` | [ADR Template](0000-adr-template.md) | Reference | — |
| `0001` | [Modular Monolith Backend & Feature-Oriented Structure](0001-modular-monolith.md) | Accepted | 2026-12-17 |
| `0002` | [DuckDB for Analytical SQL Execution](0002-duckdb-analytical-sql.md) | Accepted | 2026-12-17 |
| `0003` | [Gemini Provider Abstraction](0003-gemini-provider-abstraction.md) | Accepted | 2026-12-17 |
| `0004` | [SQLite for Initial Transactional Persistence](0004-sqlite-initial-persistence.md) | Accepted | 2026-12-17 |
| `0005` | [Controlled Tool Execution for AI Orchestration](0005-controlled-tool-execution.md) | Accepted | 2026-12-17 |
| `0006` | [Frontend Routing and Session-Held Multi-Dataset Workspace State](0006-frontend-routing-and-workspace-state.md) | Accepted | 2026-12-18 |
