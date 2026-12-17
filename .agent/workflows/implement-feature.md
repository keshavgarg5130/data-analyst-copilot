# Workflow: Implement Feature

Use this workflow when implementing any new capability in **Data Analyst Copilot**.

## 1. Onboard & Verify Context
- Read [AGENTS.md](../../AGENTS.md) and relevant scoped instructions ([backend/AGENTS.md](../../backend/AGENTS.md), [frontend/AGENTS.md](../../frontend/AGENTS.md)).
- Check [docs/project/requirements.md](../../docs/project/requirements.md), [docs/project/implementation-plan.md](../../docs/project/implementation-plan.md), and [docs/project/feature-status.md](../../docs/project/feature-status.md).
- Inspect the workspace on disk to confirm existing modules before designing changes.

## 2. Design & Contract Alignment
- If the feature changes architecture or introduces a major dependency/pattern, draft or update an ADR in [docs/decisions/](../../docs/decisions/README.md).
- If the feature adds or modifies HTTP endpoints, follow [add-api-endpoint.md](add-api-endpoint.md) and align backend Pydantic DTOs with frontend TypeScript types.
- Verify security constraints: no leaked secrets, validated uploads/inputs, read-only SQL guardrails for DuckDB, untrusted-data handling in Gemini prompts.

## 3. Implement Incrementally
- **Backend:** Follow Router -> Service -> Repository / Analytics / AI Adapter layering. Keep business logic out of routers.
- **Frontend:** Implement typed API wrapper, hooks/state management, and all UI states (loading, empty, error, partial/truncated, success).
- Keep functions small, typed, and well-documented.

## 4. Verify with Automated Tests
- Run `pytest` for backend unit and integration tests (mock Gemini calls).
- Run `vitest` for frontend component, hook, and error/loading state tests.
- Run linters, type checks, and builds where configured.
- Do not claim tests pass unless observed after the final edit.

## 5. Documentation Governance Updates
- Update [docs/project/feature-status.md](../../docs/project/feature-status.md).
- Update [docs/api/README.md](../../docs/api/README.md) if API contracts changed.
- Update [.env.example](../../.env.example) and [docs/development/README.md](../../docs/development/README.md) if environment variables changed.
- Update [README.md](../../README.md) if setup or usage commands changed.
- Verify all Markdown links resolve before finishing.
