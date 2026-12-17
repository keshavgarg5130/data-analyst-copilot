# GEMINI.md — Gemini / Antigravity Agent Adapter

This file adapts Gemini-based coding agents (such as Antigravity and Gemini CLI) to the canonical repository specification. **Do not treat this file as a separate rule set.**

## Mandatory Pre-Change Protocol

Before making any changes:
1. Read [AGENTS.md](AGENTS.md).
2. Read this file (`GEMINI.md`) and applicable scoped rules ([backend/AGENTS.md](backend/AGENTS.md), [frontend/AGENTS.md](frontend/AGENTS.md)).
3. Read [docs/project/agent-handoff.md](docs/project/agent-handoff.md).
4. Read [docs/project/feature-status.md](docs/project/feature-status.md).
5. Read relevant architecture ([docs/architecture/README.md](docs/architecture/README.md)) and API documentation ([docs/api/README.md](docs/api/README.md)).
6. Inspect the existing implementation on disk.
7. Identify the next incomplete task.

Do not assume anything from previous conversations. Do not implement features until you understand the current repository state.

## Canonical References

- **Documentation Hub:** [docs/README.md](docs/README.md)
- **Standard Workflows:** [.agent/workflows/](.agent/workflows/implement-feature.md) (`implement-feature.md`, `fix-bug.md`, `add-api-endpoint.md`, `code-review.md`, `release-check.md`)

## Operational Reminders

- Inspect the workspace on disk before assuming any planned files exist.
- Enforce all documentation governance rules in [AGENTS.md](AGENTS.md#12-documentation-maintenance-rules-governance).
- Never report unexecuted tests or unverified behavior as passing.
