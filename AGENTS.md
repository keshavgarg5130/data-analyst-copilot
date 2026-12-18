# AGENTS.md — Data Analyst Copilot

> **Canonical Source of Truth.** This repository is designed to be understood, maintained, and extended by any AI coding agent (Antigravity, Claude Code, Cursor, OpenAI Codex, Windsurf, or others) as well as human engineers. The repository itself—not any agent's conversation history—is the authoritative record of architecture, conventions, and project state.

---

## 1. Project Purpose

**Data Analyst Copilot** is an AI-assisted data analysis platform that enables users to upload and inspect tabular datasets, explore schemas and summary statistics, ask natural-language analytical questions, execute validated analytical queries, and review generated insights and visualizations.

**Current Repository State:** Phases 1–3 complete and verified offline (AI suite uses `FakeLLMProvider`/mocked SDK; live Gemini calls require `GEMINI_API_KEY`). The FastAPI backend and React + Vite + TypeScript frontend expose health/readiness probes, CSV-only dataset upload/profiling/management, persistent analysis sessions and messages, a bounded Gemini tool-calling Copilot orchestrator, read-only DuckDB analytics/SQL validation with timeout and row limits, direct session SQL execution, result tables, and chart rendering. Parquet ingestion, dataset sample-row preview UI, a separate query-execution audit table, live Gemini verification, and Docker Compose verification remain pending. See [docs/project/feature-status.md](docs/project/feature-status.md) for live status.

---

## 2. Technology Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React + Vite + TypeScript | Interactive UI, dataset upload, query/chat workspace, results & charts |
| **Frontend Testing** | Vitest + React Testing Library | Component, hook, state, and API client unit/integration tests |
| **Backend API** | Python + FastAPI + Pydantic v2 | HTTP API, request/response validation, orchestration |
| **Backend Testing** | Pytest | Unit and API/database integration tests |
| **Analytical Engine** | Pandas + DuckDB | Dataset profiling, ingestion, vectorized transforms, analytical SQL execution |
| **Metadata Persistence** | SQLite + SQLAlchemy 2.0 | Dataset registry, analysis sessions, chat messages and embedded artifacts (separate query audit table deferred) |
| **AI Integration** | Google Gemini API | Natural-language-to-SQL/analysis planning, schema-aware reasoning, insight synthesis |
| **Containerization** | Docker | Reproducible backend/frontend builds and local/prod orchestration |

---

## 3. Architecture Principles

1. **Repository as Single Source of Truth:** All decisions, contracts, requirements, and status live in version-controlled Markdown and code—never in ephemeral chat context.
2. **Strict Layer Separation:**
   - **API / Transport Layer:** Route definitions, request validation, HTTP status mapping, dependency injection. Zero business logic or raw SQL.
   - **Service Layer:** Use-case orchestration, transaction boundaries, AI workflow coordination, authorization/policy checks.
   - **Data / Repository Layer:** SQLAlchemy persistence for metadata (`SQLite`) and isolated analytical execution (`DuckDB` / `Pandas`).
   - **AI Adapter Layer:** Encapsulated Google Gemini API client, prompt templates, structured output parsing, and retry/timeout policy.
3. **Dual-Engine Data Isolation:**
   - **SQLite + SQLAlchemy** owns transactional application state (dataset metadata, sessions, chat messages and embedded tool/table/chart artifacts; separate query logs remain deferred).
   - **DuckDB + Pandas** owns analytical datasets and read/compute queries over uploaded files. Never mix transactional metadata mutations into analytical DuckDB queries.
4. **AI Output Is Untrusted Input:** Every SQL query, filter, or chart spec returned by Gemini must be parsed, schema-validated, and safety-checked before execution against DuckDB or rendering in the UI.
5. **Typed Contracts Across Boundaries:** Backend boundaries use Pydantic schemas; frontend boundaries use strict TypeScript interfaces aligned with [docs/api/README.md](docs/api/README.md).
6. **Fail Explicitly:** Return structured errors with actionable codes; never silently swallow exceptions or fabricate fallback data.

---

## 4. Folder Structure

Files marked `(planned)` define target structure for future phases and do not yet exist in the repository.

```text
data-analyst-copilot/
├── AGENTS.md                   # Canonical root agent instructions (this file)
├── GEMINI.md                   # Adapter for Gemini / Antigravity agents
├── CLAUDE.md                   # Adapter for Claude Code agents
├── README.md                   # Project overview & quickstart
├── CHANGELOG.md                # Release history
├── .env.example                # Documented environment variable template
├── docker-compose.yml          # Multi-service container manifests (runtime unverified)
├── .cursor/
│   └── rules/                  # Scoped Cursor IDE rules (.mdc)
├── .agent/
│   └── workflows/              # Reusable step-by-step agent workflows
├── backend/
│   ├── AGENTS.md               # Scoped backend instructions
│   ├── pyproject.toml          # Python dependencies & tool config
│   ├── Dockerfile              # Backend container definition
│   ├── app/                    # FastAPI application source
│   └── tests/                  # Pytest test suite
├── frontend/
│   ├── AGENTS.md               # Scoped frontend instructions
│   ├── package.json            # Node dependencies & scripts
│   ├── Dockerfile              # Frontend container definition
│   ├── src/                    # React + TypeScript source
│   └── tests/                  # Vitest test suite
└── docs/
    ├── README.md               # Documentation index & navigation
    ├── architecture/           # System architecture & data flow docs
    ├── engineering/            # Cross-cutting engineering standards
    ├── api/                    # API contracts, schemas & error specifications
    ├── ai/                     # Gemini integration, prompting & guardrails
    ├── decisions/              # Architecture Decision Records (ADRs)
    ├── development/            # Local setup, Docker, testing & CI guides
    └── project/                # Requirements, plan, status, roadmap, issues
```

---

## 5. Coding Conventions

- **Explicit Types Everywhere:** Full Python type annotations (`from __future__ import annotations` / PEP 484+ / Pydantic v2) and strict TypeScript (`"strict": true`, no `any`).
- **Small, Single-Purpose Units:** Keep functions and components focused with shallow nesting and early returns. Extract shared helpers instead of duplicating logic across modules.
- **Configuration via Environment:** Validate all runtime settings at startup through typed configuration objects; never hardcode URLs, ports, file paths, or secrets.
- **Docstrings & Comments:** Write concise docstrings on public classes, functions, services, and hooks. Comments must explain *why* (invariants, edge cases, safety constraints), not *what*.
- **Scope-Specific Rules:** Always follow [backend/AGENTS.md](backend/AGENTS.md) for Python/FastAPI code and [frontend/AGENTS.md](frontend/AGENTS.md) for React/TypeScript code.

---

## 6. Naming Conventions

| Artifact | Convention | Example |
| :--- | :--- | :--- |
| Documentation & root dirs | `kebab-case` (except standard uppercase root files) | `docs/project/feature-status.md`, `AGENTS.md` |
| Python modules, functions, vars | `snake_case` | `dataset_service.py`, `profile_dataframe` |
| Python classes, Pydantic, ORM | `PascalCase` | `DatasetMetadata`, `QueryRequest` |
| React component files & symbols | `PascalCase` | `DatasetUploader.tsx`, `SqlPreviewCard` |
| TS hooks, utils, vars, functions | `camelCase` | `useDatasetList.ts`, `formatQueryDuration` |
| Constants & env variables | `UPPER_SNAKE_CASE` | `MAX_UPLOAD_BYTES`, `GEMINI_API_KEY` |
| SQLite tables & columns | `snake_case`, plural tables | `datasets`, `analysis_sessions`, `created_at` |
| REST API paths | Lowercase `kebab-case`, plural nouns | `/api/v1/sessions/{session_id}/messages` |
| ADRs | `NNNN-short-kebab-title.md` | `0001-dual-sqlite-duckdb-storage.md` |
| Git branches | `<type>/<short-kebab-name>` | `feat/dataset-upload`, `fix/duckdb-timeout` |

---

## 7. Testing Requirements

1. **Tests Are Mandatory for Completion:** No feature, bug fix, or API change is complete without automated tests covering happy paths, validation failures, and key edge cases.
2. **Backend (`pytest`):**
   - Unit test services, SQL safety validators, and Pandas/DuckDB transformations in isolation.
   - Integration test FastAPI endpoints with temporary SQLite databases and DuckDB files.
   - Mock Google Gemini API calls in automated test suites so tests remain deterministic and offline-capable.
3. **Frontend (`vitest`):**
   - Test components and custom hooks with React Testing Library and mocked API boundaries.
   - Explicitly test loading, empty, error, and success UI states.
4. **Honesty in Verification:** Only report tests as passing if you executed them after your final edit and observed all reported assertions pass. Never extrapolate or claim unverified checks succeeded.

---

## 8. Security Requirements

1. **Secrets Hygiene:** Never commit `.env`, API keys (`GEMINI_API_KEY`), tokens, or credentials. Keep `.env.example` populated with safe placeholder names only.
2. **Upload & Filesystem Safety:** Validate uploaded file extensions, MIME types, and byte size limits. Store files using server-generated UUIDs/paths; never trust user-supplied filenames in filesystem paths (prevent path traversal).
3. **SQL & Analytical Execution Guardrails:**
   - Use SQLAlchemy parameterized queries for all SQLite operations.
   - Restrict AI-generated DuckDB queries to read-only analytical `SELECT` / `WITH` statements over registered dataset views/tables. Reject DDL/DML (`DROP`, `ALTER`, `INSERT`, `UPDATE`, `DELETE`, `COPY`, `ATTACH`, `INSTALL`, `LOAD`), enforce row limits and execution timeouts, and disable external file/network access in DuckDB.
4. **Prompt Injection Defense:** Treat dataset filenames, column headers, and sampled cell values as untrusted data when assembling Gemini prompts; delimit data sections clearly and never grant the model executable privileges based on dataset contents.
5. **Network & Error Hygiene:** Restrict CORS origins via environment config; never return raw stack traces, SQLite paths, or secrets in HTTP error responses.

---

## 9. API Design Principles

- **Versioning:** Prefix all application endpoints with `/api/v1/`. Provide unversioned `/health` and `/ready` operational probes.
- **Resource Semantics:** Use standard HTTP verbs (`GET`, `POST`, `PATCH`, `DELETE`) and accurate status codes (`200`, `201`, `204`, `400`, `404`, `409`, `422`, `429`, `500`, `502`).
- **Standard Error Envelope:** All `4xx`/`5xx` JSON responses use a consistent structure (`error.code`, `error.message`, `error.details`, `request_id`) defined in [docs/api/README.md](docs/api/README.md).
- **Schema Separation:** Never return SQLAlchemy ORM instances directly from endpoints; map explicitly to Pydantic response models.
- **Bounded Responses:** Paginate list endpoints and enforce upper bounds on query result rows returned to the frontend.

---

## 10. Database Conventions

- **SQLite + SQLAlchemy 2.0:**
  - Use typed declarative models (`Mapped[...]`, `mapped_column(...)`).
  - Every table has an explicit primary key and UTC `created_at` / `updated_at` timestamps.
  - Isolate database access in repository classes; manage transactions in the service layer.
  - Introduce schema migrations (e.g., Alembic) before non-trivial schema evolution; never apply ad-hoc manual DDL to persistent databases.
- **DuckDB + Pandas:**
  - Use DuckDB for analytical queries and Pandas for schema profiling/data normalization where appropriate.
  - Scope tables/views explicitly to dataset identifiers, configure memory/thread limits, and close connections deterministically.

---

## 11. AI Integration Principles

- **Backend-Only AI Calls:** All Google Gemini API requests execute on the backend; `GEMINI_API_KEY` must never reach the browser.
- **Adapter Pattern:** Wrap the Gemini client behind a clean interface so prompts, model names, retries, and response parsing are testable and replaceable.
- **Structured Outputs:** Request schema-constrained JSON responses (validated via Pydantic) for generated SQL, explanations, and visualization specs.
- **Minimal, Safe Context:** Send table schemas, column types, and bounded metadata/safe statistics—never dump unbounded raw datasets into prompts.
- **Resilience & Observability:** Configure explicit request timeouts, bounded retries for transient `429`/`5xx` errors, and log model ID, prompt version, latency, and token usage (never secrets or sensitive data).

---

## 12. Documentation Maintenance Rules (Governance)

All agents and contributors **must** enforce these rules before marking any task complete:

1. **Feature Status:** Every major feature must update [docs/project/feature-status.md](docs/project/feature-status.md).
2. **Architectural Decisions:** Every architectural change must create or update an ADR in [docs/decisions/](docs/decisions/README.md).
3. **API Contracts:** Every API contract change must update API documentation in [docs/api/README.md](docs/api/README.md) (and associated endpoint specs).
4. **Environment Variables:** Every new environment variable must update [.env.example](.env.example) and setup documentation in [docs/development/README.md](docs/development/README.md).
5. **Known Issues:** Every bug fix must update [docs/project/known-issues.md](docs/project/known-issues.md) when relevant (resolving existing entries or documenting discovered limitations).
6. **Changelog:** Every meaningful release must update [CHANGELOG.md](CHANGELOG.md).
7. **Setup Accuracy:** [README.md](README.md) setup instructions must remain accurate to the actual repository state.
8. **Verification Honesty:** Never claim an untested feature is verified.
9. **No Contradictions:** Do not create documentation that contradicts existing implementation. Clearly distinguish implemented behavior from planned design.

---

## 13. Git and Commit Conventions

- **Commit Format:** Conventional Commits — `<type>(<scope>): <imperative summary>`
  - Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `ci`
  - Examples: `feat(backend): add csv dataset upload endpoint`, `docs(adr): record duckdb read-only sandbox decision`
- **Atomic Commits:** Keep commits focused on one logical change; update matching tests and documentation in the same change set.
- **Ignored Artifacts:** Never commit `.env`, `.venv/`, `node_modules/`, `__pycache__/`, `.pytest_cache/`, local `.sqlite` / `.duckdb` files, or uploaded test datasets outside test fixtures.

---

## 14. Feature Completion Criteria (Definition of Done)

A task or feature is complete only when all applicable items are satisfied:

- [ ] Implementation matches requirements in [docs/project/requirements.md](docs/project/requirements.md) and scoped `AGENTS.md` conventions.
- [ ] Unit and integration tests (`pytest` / `vitest`) are added or updated and pass after the final edit.
- [ ] Type checks and linters pass cleanly without suppressed errors.
- [ ] Security guardrails (input validation, SQL safety, no leaked secrets) are verified.
- [ ] Error handling and frontend loading/empty/error states are covered.
- [ ] Documentation governance updates applied (`feature-status.md`, `docs/api/`, ADRs, `.env.example`, `known-issues.md`, `README.md`, `CHANGELOG.md`).
- [ ] All Markdown links resolve and no conflicting instructions were introduced.

---

## 15. Agent Onboarding & Handoff Protocols

### Agent Onboarding Protocol (Mandatory Before Any Changes)

Every new agent must execute this sequence in order:

1. Read root [AGENTS.md](AGENTS.md) (this file).
2. Read your tool-specific adapter if available ([GEMINI.md](GEMINI.md), [CLAUDE.md](CLAUDE.md), [.cursor/rules/core-governance.mdc](.cursor/rules/core-governance.mdc)).
3. Read the relevant scoped `AGENTS.md` ([backend/AGENTS.md](backend/AGENTS.md), [frontend/AGENTS.md](frontend/AGENTS.md)).
4. Read [docs/README.md](docs/README.md).
5. Read [docs/project/agent-handoff.md](docs/project/agent-handoff.md).
6. Read [docs/project/feature-status.md](docs/project/feature-status.md).
7. Read relevant architecture ([docs/architecture/README.md](docs/architecture/README.md)) and API documentation ([docs/api/README.md](docs/api/README.md)).
8. Inspect actual source code on disk before making changes (never assume planned files exist).
9. Verify whether documented features match actual implementation.

**Concise Onboarding Checklist:**
- [ ] Root `AGENTS.md`, tool adapter, and scoped `AGENTS.md` read
- [ ] `docs/README.md`, `docs/project/agent-handoff.md`, and `docs/project/feature-status.md` read
- [ ] Relevant architecture & API docs read
- [ ] Actual files on disk inspected and verified against docs
- [ ] Next incomplete task identified from `agent-handoff.md` and `implementation-plan.md`

### Agent Handoff Protocol (Mandatory Before Finishing a Task)

Before completing any session, every agent must:

1. Summarize changed files.
2. Record implemented features.
3. Record actual test results observed after the final edit.
4. Record incomplete work.
5. Record known issues.
6. Update relevant documentation (`docs/api/`, ADRs, `.env.example`, `README.md`, `CHANGELOG.md`).
7. Update [docs/project/feature-status.md](docs/project/feature-status.md).
8. Update [docs/project/agent-handoff.md](docs/project/agent-handoff.md), preserving relevant historical entries.
9. Recommend the next development task.

**Non-negotiables:**
- Do not assume anything from previous conversations.
- Do not implement features until you understand the current repository state.
- Never delete previous important handoff information without preserving relevant history.
- Check [.agent/workflows/](.agent/workflows/implement-feature.md) for the matching task checklist.
