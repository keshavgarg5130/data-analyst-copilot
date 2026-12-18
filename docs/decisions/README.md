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
| `0006` | [CSV-Only Dataset Ingestion for Phase 2](0006-csv-only-phase-2-ingestion.md) | Accepted | 2026-12-18 |
| `0007` | [Phase 3 Copilot Orchestration, Session Context & SQL Guardrails](0007-phase-3-copilot-session-sql-guardrails.md) | Accepted | 2026-12-18 |
| `0008` | [Multi-Page Workspace on Top of the Phase 3 Copilot](0008-multi-page-workspace-on-phase-3.md) | Accepted | 2026-12-18 |
