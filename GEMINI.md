# GEMINI.md — Gemini / Antigravity Agent Adapter

This file adapts Gemini-based coding agents (such as Antigravity and Gemini CLI) to the canonical repository specification. **Do not treat this file as a separate rule set.**

## Canonical Instructions

1. **Root Specification:** Read and follow [AGENTS.md](AGENTS.md) as the primary source of truth.
2. **Scoped Rules:**
   - Backend (`backend/**`): [backend/AGENTS.md](backend/AGENTS.md)
   - Frontend (`frontend/**`): [frontend/AGENTS.md](frontend/AGENTS.md)
3. **Documentation & Project State:** Start at [docs/README.md](docs/README.md) and inspect [docs/project/feature-status.md](docs/project/feature-status.md) before proposing or implementing changes.
4. **Standard Workflows:** Follow the checklists in [.agent/workflows/](.agent/workflows/implement-feature.md) (`implement-feature.md`, `fix-bug.md`, `add-api-endpoint.md`, `code-review.md`, `release-check.md`).

## Operational Reminders

- Inspect the workspace on disk before assuming any planned files exist.
- Enforce all documentation governance rules in [AGENTS.md](AGENTS.md#12-documentation-maintenance-rules-governance).
- Never report unexecuted tests or unverified behavior as passing.
