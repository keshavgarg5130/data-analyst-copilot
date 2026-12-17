# 0002: DuckDB for Analytical SQL Execution

- **Status:** Accepted (Target Architecture; Pre-Implementation)
- **Date:** 2026-12-17
- **Deciders:** Project Owner, Architecture Team

## Context

Users upload CSV and Parquet datasets and ask natural-language questions that require aggregations, grouping, filtering, window functions, and joins. Running analytical SQL directly on SQLite is slow for columnar scans and lacks rich analytical SQL functions, while standing up an external OLAP warehouse adds heavy operational overhead.

## Decision

Adopt **DuckDB** (paired with **Pandas** for flexible ingestion/profiling utilities) as the dedicated analytical SQL engine in `backend/app/analytics/`. Registered datasets are queried as scoped read-only relations (`ds_<uuid_hex>`) behind a strict SQL AST validator, execution timeouts, and row caps. See [System Design](../architecture/system-design.md) and [Security Specification](../engineering/security.md).

## Alternatives Considered

- **Pure Pandas code generation by LLM:** Rejected because executing LLM-generated Python/Pandas code requires complex sandboxing and carries higher remote-code-execution risk than constrained read-only SQL.
- **SQLite for analytical queries:** Rejected due to row-oriented analytical performance limitations and weaker CSV/Parquet native ingestion and analytical SQL coverage.
- **External Postgres/ClickHouse server:** Rejected due to unnecessary infrastructure footprint for local-first and single-node Docker deployments.

## Consequences

### Positive
- Fast, vectorized in-process SQL over CSV and Parquet without external database servers.
- Rich analytical SQL dialect well-suited to LLM SQL generation and read-only AST validation.
- Clean isolation from transactional application metadata stored in SQLite.

### Negative / Trade-offs
- In-process memory usage must be bounded (`memory_limit`, `QUERY_TIMEOUT_SECONDS`, `MAX_QUERY_ROWS`) to protect the API server from OOMs.
- DuckDB SQL dialect nuances must be clearly documented in Gemini system prompts.

## Future Reconsideration Conditions

- Multi-gigabyte concurrent datasets exceed single-node memory/CPU limits.
- Multi-tenant horizontal scaling requires a shared remote analytical engine or distributed query workers.
