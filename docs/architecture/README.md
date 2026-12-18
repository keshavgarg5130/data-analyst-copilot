# Architecture Documentation

> **Status:** Phases 1–3 implemented and verified offline (health probes, CSV-only dataset workflow, sessions, Copilot orchestration with mocked AI, read-only SQL guardrails/analytics, frontend workspace). Live Gemini and Docker Compose runtime remain unverified. See [docs/project/feature-status.md](../project/feature-status.md) for what is currently implemented.

## High-Level System Boundaries

```text
+-----------------------+       HTTP / JSON       +----------------------------------+
| React + Vite + TS UI  | <---------------------> | FastAPI Backend (/api/v1/*)      |
| (frontend/src/)       |                         |  - API Routers & Pydantic DTOs   |
+-----------------------+                         |  - Services & Use-Case Logic     |
                                                  +--------+---------------+---------+
                                                           |               |
                              +----------------------------+               +-------------------------+
                              v                                                                      v
               +------------------------------+                                       +-----------------------------+
               | Transactional Store          |                                       | Analytical Engine           |
               | SQLite + SQLAlchemy 2.0      |                                       | DuckDB + Pandas             |
                | (datasets, sessions, chats)  |                                       | (read-only query execution) |
               +------------------------------+                                       +-----------------------------+
                                                           ^
                                                           | Schema + Safe Context
                                                           v
                                              +------------------------------+
                                              | Google Gemini API Adapter    |
                                              | (NL -> SQL / Insight Specs)  |
                                              +------------------------------+
```

## Core Architectural Decisions

1. **Dual-Engine Data Isolation:** SQLite stores application metadata, session/chat history, and embedded assistant artifacts (separate query audit log deferred); DuckDB + Pandas handles tabular ingestion, schema profiling, and analytical queries.
2. **Backend-Mediated AI:** All Google Gemini API requests execute exclusively on the backend. Every generated SQL statement passes validation before DuckDB execution.
3. **Layered Backend:** Routers -> Services -> Repositories / Analytics / AI Adapter.

## Documents

- [Architecture Overview](overview.md) — Modular monolith, feature boundaries, technology choices, module responsibilities
- [System Design](system-design.md) — Frontend, backend, dual database, AI orchestration, analytics engine, infrastructure
- [Data Flow](data-flow.md) — End-to-end Copilot query flow, CSV upload processing, direct session SQL execution
- [Backend Architecture](backend-architecture.md) — FastAPI routes, schemas, services, repositories, DuckDB/Pandas, exceptions
- [Frontend Architecture](frontend-architecture.md) — Feature-sliced React + TypeScript layout, API client, state management, UI guardrails

## Related Documents

- [AGENTS.md](../../AGENTS.md) — Canonical architecture principles
- [docs/decisions/README.md](../decisions/README.md) — Architecture Decision Records (ADRs)
- [docs/ai/README.md](../ai/README.md) — AI pipeline & guardrails
- [docs/api/README.md](../api/README.md) — HTTP API boundaries
- [docs/engineering/README.md](../engineering/README.md) — Security & testing strategy
