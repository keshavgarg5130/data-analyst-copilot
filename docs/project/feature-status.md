# Feature Status

> **Governance Rule:** Every major feature must update this file before completion per [AGENTS.md](../../AGENTS.md#12-documentation-maintenance-rules-governance). Never mark a feature as `Verified` unless automated tests have been run and observed passing.

**Last Updated:** 2026-12-17

## Status Legend

- `Not Started` — Planned, no implementation exists yet.
- `In Progress` — Partial implementation exists; not yet complete or verified.
- `Implemented (Unverified)` — Code exists, automated verification incomplete.
- `Verified` — Implemented, documented, and passing automated tests.

## Capability Matrix

| Area | Feature | Status | Notes / Verification |
| :--- | :--- | :--- | :--- |
| **Repo & Governance** | Agent instructions, adapters, docs & workflows | `Verified` | Documentation & link validation completed during Phase 0 bootstrap. |
| **Platform** | Backend FastAPI scaffold & `/health`, `/ready` | `Not Started` | Planned in Phase 1 ([implementation-plan.md](implementation-plan.md)). |
| **Platform** | Frontend React + Vite + TS scaffold | `Not Started` | Planned in Phase 1. |
| **Platform** | Docker & Docker Compose setup | `Not Started` | Planned in Phase 1. |
| **Datasets** | Dataset upload & safe storage (FR-01) | `Not Started` | Planned in Phase 2. |
| **Datasets** | Schema profiling & preview (FR-02) | `Not Started` | Planned in Phase 2. |
| **Datasets** | Dataset list & deletion (FR-03) | `Not Started` | Planned in Phase 2. |
| **Copilot & AI** | Persistent analysis sessions (FR-04) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Gemini NL-to-SQL adapter (FR-05) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Read-only DuckDB SQL validator & runner (FR-06) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Results table & chart rendering (FR-07) | `Not Started` | Planned in Phase 3. |
| **Copilot & AI** | Direct SQL editing & re-run (FR-08) | `Not Started` | Planned in Phase 3. |
| **Export** | Query result CSV/JSON export (FR-09) | `Not Started` | Planned in Phase 4 / Backlog. |
