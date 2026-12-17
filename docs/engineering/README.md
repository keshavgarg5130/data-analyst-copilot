# Engineering Standards

This directory holds cross-cutting engineering guides (testing strategy, security controls, observability, and release standards) that complement the canonical rules in [AGENTS.md](../../AGENTS.md).

## Engineering Specifications

- [Security Specification](security.md) — Upload security, SQL AST restrictions, DuckDB isolation, auth considerations, secrets management
- [Testing Strategy](testing-strategy.md) — Backend unit/integration (Pytest), frontend (Vitest), and E2E/container verification strategy

## Primary Standards

- **Root Conventions & Governance:** [AGENTS.md](../../AGENTS.md)
- **Backend Standards (Python / FastAPI / Pytest):** [backend/AGENTS.md](../../backend/AGENTS.md)
- **Frontend Standards (React / TypeScript / Vitest):** [frontend/AGENTS.md](../../frontend/AGENTS.md)

## Operational Checklists

- Feature implementation workflow: [.agent/workflows/implement-feature.md](../../.agent/workflows/implement-feature.md)
- Bug resolution workflow: [.agent/workflows/fix-bug.md](../../.agent/workflows/fix-bug.md)
- Code review checklist: [.agent/workflows/code-review.md](../../.agent/workflows/code-review.md)
- Release readiness verification: [.agent/workflows/release-check.md](../../.agent/workflows/release-check.md)
