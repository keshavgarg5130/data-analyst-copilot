# Known Issues & Limitations

> **Governance Rule:** Update this file whenever a notable bug is discovered or fixed, or when a known architectural limitation affects users or contributors.

## Active Issues

*No active application bugs — the repository is currently in Phase 0 (pre-implementation bootstrap).*

## Known Architectural / Environment Constraints (Design Baseline)

- **Single-Node SQLite Concurrency:** SQLite is suited for local and single-instance deployments; high-concurrency multi-worker writes will require WAL mode tuning or migrating metadata persistence in a future milestone (to be captured in an ADR if changed).
- **In-Memory / Local File Analytical Scope:** DuckDB queries run against locally staged dataset files with enforced row and timeout caps; datasets larger than configured memory/timeout bounds require future chunked/async execution support.

## Resolved Issues

*None recorded yet.*
