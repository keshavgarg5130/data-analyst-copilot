# 0001: Modular Monolith Backend & Feature-Oriented Structure

- **Status:** Accepted (Target Architecture; Pre-Implementation)
- **Date:** 2026-12-17
- **Deciders:** Project Owner, Architecture Team

## Context

Data Analyst Copilot combines file ingestion, metadata persistence, DuckDB analytical execution, and Google Gemini AI orchestration behind a React UI. At MVP stage, a small engineering team (and multiple AI coding agents) needs fast iteration, simple local/Docker deployment, and strong code modularity without distributed-systems overhead.

## Decision

Build the backend as a **modular monolith** in a single FastAPI application (`backend/app/`) with strict internal layer boundaries (`api -> services -> repositories / analytics / ai`) and feature-aligned frontend modules (`frontend/src/features/`). See [Architecture Overview](../architecture/overview.md) and [Backend Architecture](../architecture/backend-architecture.md).

## Alternatives Considered

- **Microservices (separate Ingestion, AI, and Query services):** Rejected due to premature network, deployment, schema-duplication, and local-development complexity for an MVP.
- **Unstructured flat scripts / fat FastAPI routes:** Rejected because mixing SQLAlchemy, DuckDB, and Gemini SDK code inside routers hurts testability and agent maintainability.

## Consequences

### Positive
- Single backend process and single Docker container to build, debug, and test.
- Strict internal interfaces (`repositories/`, `analytics/`, `ai/`) allow clean extraction into separate services later if needed.
- Feature-sliced frontend modules keep UI changes localized and predictable.

### Negative / Trade-offs
- CPU-heavy DuckDB/Pandas tasks share the backend process and must be offloaded to worker threads with strict timeouts/memory limits so API latency remains responsive.
- Developers must enforce layer import discipline during code review ([.agent/workflows/code-review.md](../../.agent/workflows/code-review.md)).

## Future Reconsideration Conditions

- Sustained analytical CPU load causes API starvation despite threadpool offloading, requiring an async worker queue or dedicated analytics worker service.
- Independent scaling or separate release cadences are needed for AI orchestration vs. dataset ingestion.
