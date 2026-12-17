# Workflow: Release Check

Use this workflow before tagging a release or declaring a milestone complete.

## 1. Automated Verification
- Verify backend test suite (`pytest`), type checks, and linters pass cleanly on a clean workspace.
- Verify frontend test suite (`vitest`), TypeScript type check, linter, and production build pass cleanly.
- Verify Docker builds (`docker compose build` / `docker compose up`) succeed when container definitions exist, and `/health` and `/ready` probes respond as expected.
- Record only actually observed test and build outputs.

## 2. Security & Configuration Hygiene
- Confirm no `.env`, API keys, credentials, or local `.sqlite`/`.duckdb` files are tracked by Git.
- Confirm [.env.example](../../.env.example) lists every required environment variable with safe placeholder values and matches [docs/development/README.md](../../docs/development/README.md).
- Confirm `GEMINI_API_KEY` is never referenced in frontend code or `VITE_*` variables.

## 3. Documentation & Project State Audit
- [docs/project/feature-status.md](../../docs/project/feature-status.md) accurately reflects verified vs. unverified/unstarted features.
- [docs/project/known-issues.md](../../docs/project/known-issues.md) lists all known unresolved issues and limitations.
- [docs/api/README.md](../../docs/api/README.md) matches implemented FastAPI routes and schemas.
- [docs/decisions/README.md](../../docs/decisions/README.md) includes ADRs for all architectural changes.
- [README.md](../../README.md) setup instructions work end-to-end as written.
- [CHANGELOG.md](../../CHANGELOG.md) is updated with the release version, date, and categorized changes.

## 4. Link & Consistency Validation
- Verify all Markdown links across the repository resolve.
- Verify no agent adapter (`GEMINI.md`, `CLAUDE.md`, `.cursor/rules/*`) contradicts [AGENTS.md](../../AGENTS.md).
