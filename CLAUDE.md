# CLAUDE.md — Claude Code Agent Adapter

This file adapts Claude Code and compatible agents to the canonical repository specification. **Do not duplicate rules here; always defer to `AGENTS.md`.**

## Canonical Instructions

1. **Root Specification:** Read and follow [AGENTS.md](AGENTS.md) before planning or editing code.
2. **Scoped Rules:**
   - Backend (`backend/**`): [backend/AGENTS.md](backend/AGENTS.md)
   - Frontend (`frontend/**`): [frontend/AGENTS.md](frontend/AGENTS.md)
3. **Documentation & Live State:** Navigate via [docs/README.md](docs/README.md) and check [docs/project/feature-status.md](docs/project/feature-status.md) and [docs/project/known-issues.md](docs/project/known-issues.md).
4. **Task Workflows:** Use the step-by-step checklists in [.agent/workflows/](.agent/workflows/implement-feature.md) (`implement-feature.md`, `fix-bug.md`, `add-api-endpoint.md`, `code-review.md`, `release-check.md`).

## Verification & Governance

- Verify actual repository contents on disk rather than assuming planned modules exist.
- Complete required updates to `docs/project/feature-status.md`, `docs/api/`, `docs/decisions/`, `.env.example`, `CHANGELOG.md`, and `README.md` per [AGENTS.md](AGENTS.md#12-documentation-maintenance-rules-governance).
- Only report test results observed directly after your final edit.
