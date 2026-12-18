# CLAUDE.md — Claude Code Agent Adapter

This file adapts Claude Code and compatible agents to the canonical repository specification. **Do not duplicate rules here; always defer to `AGENTS.md`.**

## Mandatory Pre-Change Protocol

Before making any changes:
1. Read [AGENTS.md](AGENTS.md).
2. Read this file (`CLAUDE.md`) and applicable scoped rules ([backend/AGENTS.md](backend/AGENTS.md), [frontend/AGENTS.md](frontend/AGENTS.md)).
3. Read [docs/project/agent-handoff.md](docs/project/agent-handoff.md).
4. Read [docs/project/feature-status.md](docs/project/feature-status.md).
5. Read relevant architecture ([docs/architecture/README.md](docs/architecture/README.md)) and API documentation ([docs/api/README.md](docs/api/README.md)).
6. Inspect the existing implementation on disk.
7. Identify the next incomplete task.

Do not assume anything from previous conversations. Do not implement features until you understand the current repository state.

## Canonical References

- **Documentation Hub:** [docs/README.md](docs/README.md) and [docs/project/known-issues.md](docs/project/known-issues.md)
- **Task Workflows:** [.agent/workflows/](.agent/workflows/implement-feature.md) (`implement-feature.md`, `fix-bug.md`, `add-api-endpoint.md`, `code-review.md`, `release-check.md`)

## Verification & Governance

- Verify actual repository contents on disk rather than assuming planned modules exist.
- Complete required updates to `docs/project/feature-status.md`, `docs/api/`, `docs/decisions/`, `.env.example`, `CHANGELOG.md`, and `README.md` per [AGENTS.md](AGENTS.md#12-documentation-maintenance-rules-governance).
- Only report test results observed directly after your final edit.
hi
