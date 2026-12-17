# Workflow: Code Review

Use this workflow to audit a diff, pull request, or completed feature before merging.

## 1. Scope & Architecture Check
- Verify changes adhere to [AGENTS.md](../../AGENTS.md), [backend/AGENTS.md](../../backend/AGENTS.md), and [frontend/AGENTS.md](../../frontend/AGENTS.md).
- Confirm thin FastAPI routers, isolated services/repositories, and pure/typed React components.
- Flag any duplicated logic, oversized functions, or unguarded `any` / untyped Python signatures.

## 2. Security & Reliability Audit
- **Secrets:** Confirm no `.env`, `GEMINI_API_KEY`, or tokens appear in code, tests, logs, or `VITE_*` variables.
- **Inputs & Uploads:** Verify size/type validation and path-traversal-safe storage paths.
- **SQL & AI Safety:** Confirm SQLite uses parameterized SQLAlchemy queries, DuckDB restricts AI SQL to read-only `SELECT`/`WITH` with row/timeout limits, and Gemini prompt builders treat dataset content as untrusted data.
- **Error Handling:** Verify structured error envelope usage with no raw stack traces exposed.

## 3. Frontend & UX Audit
- Verify loading, empty, error, and truncated-result states are explicitly handled.
- Confirm no `dangerouslySetInnerHTML` is used on LLM output or dataset cell values.

## 4. Test & Verification Integrity
- Confirm automated tests (`pytest` / `vitest`) cover happy paths, validation errors, and edge cases without live paid Gemini calls.
- Verify reported test results match actually observed command outputs after the final edit.

## 5. Documentation Governance Audit
- Check updates to [docs/project/feature-status.md](../../docs/project/feature-status.md), [docs/api/README.md](../../docs/api/README.md), [docs/decisions/](../../docs/decisions/README.md), [.env.example](../../.env.example), [docs/project/known-issues.md](../../docs/project/known-issues.md), [README.md](../../README.md), and [CHANGELOG.md](../../CHANGELOG.md) as applicable.
- Confirm no documentation contradicts the actual implementation.
