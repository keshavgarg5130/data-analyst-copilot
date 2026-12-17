# Documentation Index

Welcome to the **Data Analyst Copilot** documentation hub. All documentation lives in the repository and must stay synchronized with code and architectural decisions per [AGENTS.md](../AGENTS.md#12-documentation-maintenance-rules-governance).

## Canonical Agent & Engineering Rules

- [AGENTS.md](../AGENTS.md) — Root specification (purpose, stack, architecture, conventions, security, governance, onboarding)
- [backend/AGENTS.md](../backend/AGENTS.md) — Python, FastAPI, Pydantic, SQLAlchemy, DuckDB/Pandas, Pytest
- [frontend/AGENTS.md](../frontend/AGENTS.md) — React, Vite, TypeScript, API integration, state, Vitest

## Documentation Sections

| Directory | Purpose | Entrypoint |
| :--- | :--- | :--- |
| **Architecture** | System boundaries, dual-store data model, execution flow | [docs/architecture/README.md](architecture/README.md) |
| **Engineering** | Cross-cutting standards, testing, security, observability | [docs/engineering/README.md](engineering/README.md) |
| **API** | REST endpoint contracts, DTOs, error envelope, versioning | [docs/api/README.md](api/README.md) |
| **AI** | Google Gemini integration, prompt contracts, SQL guardrails | [docs/ai/README.md](ai/README.md) |
| **Decisions (ADRs)** | Immutable Architecture Decision Records & template | [docs/decisions/README.md](decisions/README.md) |
| **Development** | Environment setup, Docker, test commands, CI workflow | [docs/development/README.md](development/README.md) |
| **Project State** | Requirements, implementation plan, status, roadmap, issues | [docs/project/README.md](project/README.md) |

## Governance Quick Reference

- Every agent must read [docs/project/agent-handoff.md](project/agent-handoff.md) and [docs/project/feature-status.md](project/feature-status.md) before making changes (and update them before handoff).
- Major features must update [docs/project/feature-status.md](project/feature-status.md).
- Architectural changes must record an ADR under [docs/decisions/](decisions/README.md).
- API changes must update [docs/api/README.md](api/README.md).
- New environment variables must update [.env.example](../.env.example) and [docs/development/README.md](development/README.md).
- Relevant bug fixes must update [docs/project/known-issues.md](project/known-issues.md).
- Meaningful releases must update [CHANGELOG.md](../CHANGELOG.md).
