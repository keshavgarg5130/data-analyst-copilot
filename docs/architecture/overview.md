# Architecture Overview

> **Status:** Phases 1–3 implemented and verified offline (health probes, CSV-only datasets, sessions, Copilot orchestration with mocked AI, read-only SQL guardrails/analytics, frontend chat/results/charts/SQL runner). Live Gemini and Docker Compose runtime remain unverified. See [docs/project/feature-status.md](../project/feature-status.md) and [docs/project/agent-handoff.md](../project/agent-handoff.md).

---

## 1. Architectural Style: Feature-Oriented Modular Monolith

**Data Analyst Copilot** uses a **modular monolith** architecture ([ADR-0001](../decisions/0001-modular-monolith.md)) paired with **feature-based domain boundaries**:

- **Backend (FastAPI):** Single deployable Python service organized by strict technical layers (`api -> services -> repositories / analytics / ai`) with cohesive domain modules for datasets, analytics/sessions, and Copilot/tools. This keeps deployment simple while allowing clean extraction of heavy analytical or AI workloads later if scale demands it.
- **Frontend (React + Vite + TypeScript):** Feature-sliced SPA (`src/features/datasets`, `src/features/copilot-chat`, plus shared results/charts under `src/features/copilot-chat/` and `src/components/charts/`) supported by shared UI primitives (`src/components/`) and a centralized typed HTTP client (`src/api/`).

---

## 2. System Boundaries

```text
+-------------------------------------------------------------------+
| Browser Client (React + Vite + TypeScript)                        |
|  - Feature modules: datasets, sessions, copilot-chat, results     |
|  - Centralized API client (VITE_API_BASE_URL)                     |
+---------------------------------+---------------------------------+
                                  | HTTPS / JSON & multipart upload
                                  v
+-------------------------------------------------------------------+
| FastAPI Application Boundary (backend/app/)                       |
|  - Transport: /health, /ready, /api/v1/* + Error Envelope         |
|  - Services: DatasetService, SessionService, AgentOrchestrator    |
|  - Guardrails: Upload validation, SQL AST validator, ToolRegistry |
+---------+-----------------------+-----------------------+---------+
          |                       |                       |
          v                       v                       v
+-------------------+   +-------------------+   +-------------------+
| Metadata Store    |   | Analytical Engine |   | External LLM API  |
| SQLite +          |   | DuckDB + Pandas   |   | Google Gemini API |
| SQLAlchemy 2.0    |   | (Read-only SQL &  |   | (Behind Provider  |
| (Datasets, Chat,  |   |  Profiling over   |   |  Abstraction)     |
|  Query History)   |   |  Uploaded Files)  |   |                   |
+-------------------+   +-------------------+   +-------------------+
```

### Boundary Rules
1. **No Direct Browser-to-AI or Browser-to-Data Access:** The React client communicates exclusively with the FastAPI backend. `GEMINI_API_KEY` and local file paths never leave the server.
2. **Dual-Engine Data Isolation:** Transactional metadata (`SQLite`) is strictly separated from analytical compute (`DuckDB` + `Pandas`) ([ADR-0002](../decisions/0002-duckdb-analytical-sql.md), [ADR-0004](../decisions/0004-sqlite-initial-persistence.md)).
3. **Controlled AI Execution:** The LLM never executes raw queries or touches the filesystem directly. Every action flows through the allowlisted [Tool Registry](../ai/tool-registry.md) and read-only SQL validator ([ADR-0005](../decisions/0005-controlled-tool-execution.md)).

---

## 3. Major Modules & Responsibilities

| Module / Component | Technology | Core Responsibilities |
| :--- | :--- | :--- |
| **Web Workspace (`frontend/`)** | React, Vite, TypeScript, Tailwind CSS, Recharts | File upload UI, dataset schema/profile viewer, session chat interface, SQL preview/editor, tabular result grid, and chart rendering. |
| **API Transport (`backend/app/api/`)** | FastAPI, Pydantic v2 | Route binding, request parsing, multipart upload streaming, dependency injection, HTTP status mapping, and unified error envelopes. |
| **Domain Services (`backend/app/services/`)** | Python 3.9+ (Docker 3.11) | Dataset ingestion lifecycle, session state transitions, Copilot turn persistence, direct SQL execution, and coordinating persistence with analytics. |
| **Agent Orchestrator (`backend/app/ai/`)** | Google Gemini SDK + Adapter | Bounded tool-calling loop over an 8-tool registry, untrusted-data delimiters, provider abstraction with retries/timeouts, and artifact extraction ([ADR-0003](../decisions/0003-gemini-provider-abstraction.md), [ADR-0005](../decisions/0005-controlled-tool-execution.md), [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md)). |
| **Analytics Engine (`backend/app/analytics/`)** | DuckDB + Pandas + SQLGlot | Schema inference, column profiling, safe read-only SQL AST validation, isolated DuckDB execution with row/timeout limits, structured aggregate/compare/anomaly/chart helpers. |
| **Metadata Persistence (`backend/app/repositories/`, `models/`)** | SQLite + SQLAlchemy 2.0 | Durable storage of dataset metadata, analysis sessions, and conversation messages with embedded tool/table/chart artifacts (separate query-execution audit log deferred). |
| **Runtime Packaging** | Docker + Compose | Reproducible local and containerized builds with persistent volumes for uploaded datasets, DuckDB workspaces, and SQLite. |

---

## 4. Technology Choices Rationale

- **FastAPI + Pydantic v2:** Strong runtime validation, automatic OpenAPI contract generation, async I/O with threadpool offloading for synchronous DuckDB/Pandas work.
- **DuckDB + Pandas:** In-process vectorized SQL analytics without standing up a separate OLAP cluster, combined with Pandas for flexible ingestion profiling. Phase 2 currently ingests CSV only; Parquet support is deferred ([ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)).
- **SQLite + SQLAlchemy 2.0:** Zero-infrastructure transactional persistence for metadata and chat history with clean repository boundaries so migrating to PostgreSQL later requires minimal rework.
- **React + Vite + TypeScript:** Fast development feedback, strict static typing aligned with backend DTOs, and component/hook testability via Vitest.
- **Google Gemini API (Abstracted):** Structured JSON output and tool-calling support wrapped behind a `LLMProvider` protocol so models or vendors remain swappable.

---

## Related Documents

- [System Design](system-design.md) — Detailed subsystem design across all layers
- [Data Flow](data-flow.md) — End-to-end query and CSV upload sequences
- [Backend Architecture](backend-architecture.md) | [Frontend Architecture](frontend-architecture.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [API Contracts](../api/api-contracts.md) | [Security](../engineering/security.md) | [Testing Strategy](../engineering/testing-strategy.md)
- [Architecture Decision Records](../decisions/README.md)
