# 0004: SQLite for Initial Transactional Persistence

- **Status:** Accepted (Implemented — Phases 2–3; Alembic migrations still deferred)
- **Date:** 2026-12-17
- **Deciders:** Project Owner, Architecture Team

## Context

The backend needs durable transactional persistence for dataset metadata, schemas, analysis sessions, conversation messages, and query execution logs. At MVP stage, simplicity of setup (`docker compose up` or local Python without provisioning a separate RDBMS) is a priority.

## Decision

Use **SQLite** accessed exclusively through **SQLAlchemy 2.0** (`Mapped[...]`, typed repositories) for initial transactional metadata persistence (`DATABASE_URL`), configured with `PRAGMA foreign_keys=ON` and WAL mode. Analytical tabular data remains external to SQLite in `UPLOAD_DIR` / DuckDB. Phase 3 persists sessions, chat messages, and bounded embedded artifacts; a separate `query_executions` audit table remains deferred per [ADR-0007](0007-phase-3-copilot-session-sql-guardrails.md). See [System Design](../architecture/system-design.md) and [Backend Architecture](../architecture/backend-architecture.md).

## Alternatives Considered

- **PostgreSQL from Day 1:** Rejected for MVP because it adds another stateful container, credential setup, and operational burden for local single-user setups, while SQLAlchemy 2.0 repositories already preserve an easy upgrade path.
- **JSON files on disk:** Rejected due to lack of atomic transactions, foreign-key integrity, and structured querying.

## Consequences

### Positive
- Zero-config local development and single-file persistence in Docker volumes.
- Fast integration tests using isolated `tmp_path` SQLite databases.
- SQLAlchemy 2.0 repository abstraction decouples services from SQLite-specific syntax.

### Negative / Trade-offs
- Single-writer lock limits high-concurrency write throughput across multiple worker processes (documented in [Known Issues](../project/known-issues.md)).
- Schema evolution beyond initial MVP tables will require Alembic migrations ([backend/AGENTS.md](../../backend/AGENTS.md#7-database-migrations)).

## Future Reconsideration Conditions

- Introduction of multi-user authentication, horizontal multi-worker backend scaling, or concurrent write contention exceeding SQLite WAL capacity—at which point `DATABASE_URL` and repository/migration configuration should migrate to PostgreSQL.
