# 0006: CSV-Only Dataset Ingestion for Phase 2

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Engineering (Phase 2 implementation)

## Context

The target API specification described both CSV and Parquet uploads (`FR-01`). Phase 2 requires a safe, testable ingestion pipeline over local Python 3.9 with Pandas and DuckDB. Parquet adds format-specific validation, MIME handling, and test fixture complexity that is not required to deliver the Phase 2 dataset workflow.

## Decision

Phase 2 accepts CSV uploads only (`.csv` extension, case-insensitive). Uploads are decoded with UTF-8, Windows-1252, or Latin-1 fallback, delimiter-sniffed across `,`, `;`, tab, and `|`, normalized to UTF-8, profiled with Pandas, and materialized into DuckDB as `ds_<uuid_hex>`. Parquet uploads are rejected with `415 UNSUPPORTED_MEDIA_TYPE` and deferred to a later phase.

## Alternatives Considered

- **CSV + Parquet now:** Larger validation/test surface in Phase 2; Parquet tooling can be added behind the same `DatasetService` ingestion boundary later.
- **CSV only with no explicit decision record:** Would leave API docs, requirements, and code inconsistent about supported formats.

## Consequences

### Positive
- Clear, documented upload contract and deterministic error codes (`415`, `413`, `422`).
- Ingestion validation is explicit (encoding, delimiter, structural integrity, row/column limits) instead of relying on implicit format detection.
- Focused Phase 2 test coverage for security and profiling invariants.

### Negative / Trade-offs
- Parquet datasets cannot be uploaded yet; requirements and API docs must distinguish CSV-only Phase 2 behavior from the planned target scope.
- Adding Parquet requires extending filename/content validation, parsing, tests, and documentation.

## Future Reconsideration Conditions

- When Parquet ingestion is prioritized (e.g., Phase 3+ or user demand for columnar uploads), extend `parse_csv_bytes` with a format-dispatching ingestion module, add `.parquet`/MIME validation, and add integration tests before updating the API contract.
