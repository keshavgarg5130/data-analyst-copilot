# Workflow: Fix Bug

Use this workflow when investigating and resolving a defect.

## 1. Reproduce & Scope
- Read [AGENTS.md](../../AGENTS.md) and [docs/project/known-issues.md](../../docs/project/known-issues.md).
- Inspect the relevant files on disk (`backend/` and/or `frontend/`).
- Identify the root cause—not just the symptom—and determine whether the bug crosses API, DB, DuckDB, Gemini, or UI boundaries.

## 2. Write a Failing Regression Test First
- Add a focused `pytest` or `vitest` test that reproduces the exact failure mode.
- Run the test and confirm it fails for the expected reason before changing production code.

## 3. Implement Minimal, Clean Fix
- Fix the root cause while preserving layer boundaries and existing contracts.
- Ensure error handling returns structured errors per [docs/api/README.md](../../docs/api/README.md) without leaking sensitive details.
- Check for sibling occurrences of the same bug pattern in related modules.

## 4. Re-Verify
- Run the new regression test and the full relevant test suite (`pytest` / `vitest`), plus type checks/linters if configured.
- Confirm all observed tests pass after the final edit.

## 5. Update Documentation
- Update [docs/project/known-issues.md](../../docs/project/known-issues.md) (mark resolved or document remaining edge cases/limitations).
- Update [docs/api/README.md](../../docs/api/README.md) or [docs/project/feature-status.md](../../docs/project/feature-status.md) if behavior or status changed.
