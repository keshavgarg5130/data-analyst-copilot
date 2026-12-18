# Analytical Tool Registry

> **Status:** Implemented (Phase 3) and verified offline with mocked/fake LLM calls. Follows [ADR-0005](../decisions/0005-controlled-tool-execution.md) and [ADR-0007](../decisions/0007-phase-3-copilot-session-sql-guardrails.md).

---

## 1. Registry Principles

- **Explicit Allowlist:** Only tools statically registered in `backend/app/ai/tools/registry.py` (`ToolRegistry`) can be invoked by the Copilot orchestrator. Dynamic tool loading or arbitrary Python execution is prohibited.
- **Session-Scoped Dataset Context:** Every tool runs with server-supplied `ToolContext(dataset_ids, active_dataset_id, analytics_service)`. Optional `dataset_id` arguments may be omitted only when exactly one dataset is attached; with several attached, an omitted `dataset_id` returns tool error `DATASET_ID_REQUIRED` (listing the authorized IDs) so the model retries explicitly instead of silently analyzing the first dataset. IDs outside `dataset_ids` are rejected with `403 DATASET_NOT_AUTHORIZED`. No session dataset yields `422 NO_DATASET_CONTEXT`.
- **Strict Pydantic Validation:** Every tool input uses a strict Pydantic v2 model (`extra="forbid"`). Validation failures return a structured tool error (`UNKNOWN_TOOL`, `INVALID_TOOL_ARGUMENTS`) to the model rather than crashing the turn.
- **Bounded Outputs:** Summaries are truncated to 500 characters; serialized output sent back to the model is compacted to `MAX_TOOL_OUTPUT_CHARS`. Persisted tool-call arguments are also bounded (oversized arguments become `{"_truncated": true, "preview": "..."}`).

---

## 2. Registered Tools

All tools accept an optional `dataset_id` where noted. `get_dataset_schema`, `get_dataset_profile`, `get_sample_rows`, `aggregate_data`, `execute_readonly_sql`, `detect_anomalies`, and `generate_chart_data` default to the session's dataset only when exactly one is attached (otherwise `DATASET_ID_REQUIRED`); `compare_datasets` requires `dataset_ids` of 2–5 authorized datasets.

### Tool 1: `get_dataset_schema`

- **Purpose:** Return the selected dataset's `relation_name` (`ds_<uuid_hex>`), filename, row/column counts, and inferred schema columns (no raw rows).
- **Input:** `{}` or `{ "dataset_id": "<uuid>" }`.
- **Output:** `{ dataset_id, filename, relation_name, row_count, column_count, columns: [{ name, dtype, semantic_type }] }`.
- **Errors:** `DATASET_NOT_FOUND`, `DATASET_NOT_AUTHORIZED`, `NO_DATASET_CONTEXT`.

### Tool 2: `get_dataset_profile`

- **Purpose:** Return persisted column-level profile statistics (missing counts/percentages, unique counts, numeric stats, top categorical values, date-like hints, duplicate rows).
- **Input:** `{}` or `{ "dataset_id": "<uuid>" }`.
- **Output:** `{ dataset_id, filename, row_count, column_count, profile }`.
- **Errors:** `DATASET_NOT_FOUND`, `DATASET_NOT_AUTHORIZED`, `NO_DATASET_CONTEXT`.

### Tool 3: `get_sample_rows`

- **Purpose:** Return a small bounded preview of rows to inspect value formatting before analysis.
- **Input:**
  ```json
  {
    "dataset_id": "optional-uuid",
    "columns": ["region", "amount"],
    "limit": 5
  }
  ```
  `columns` is optional (max 30, validated against schema); `limit` is `1`–`20` default `5`, further capped by `MAX_PREVIEW_ROWS`.
- **Output:** `{ dataset_id, columns: [...], rows: [{col: value}], row_count, truncated }` (rows are objects, not positional arrays).
- **Errors:** `DATASET_NOT_FOUND`, `DATASET_NOT_AUTHORIZED`, `COLUMN_NOT_FOUND`, `NO_DATASET_CONTEXT`, `QUERY_TIMEOUT`.

### Tool 4: `aggregate_data`

- **Purpose:** Compute safe parameterized grouped metrics over one dataset.
- **Input:**
  ```json
  {
    "dataset_id": "optional-uuid",
    "group_by": ["region"],
    "metrics": [{ "column": "amount", "operation": "sum", "output_name": "total_sales" }],
    "filters": [{ "column": "region", "operator": "!=", "value": "Unknown" }],
    "date_column": "order_date",
    "date_grain": "month",
    "order_by": "total_sales",
    "order_direction": "desc",
    "limit": 20
  }
  ```
- **Bounds & rules:** `group_by` max 3 columns or a datetime `date_column` with grain `day|week|month|quarter|year`; `metrics` 1–6 using `count|sum|avg|min|max|median` (default `count`); `filters` max 10 with operators `=`, `!=`, `>`, `>=`, `<`, `<=`, `contains`, `not_contains`, `is_null`, `is_not_null`; `limit` 1–100. Filters and identifiers are parameterized/quoted; numeric aggregations validate `semantic_type == "numeric"`.
- **Output:** `{ dataset_id, columns, rows, row_count, truncated, dimension_keys, metric_keys, assumptions }`.
- **Errors:** `COLUMN_NOT_FOUND`, `INCOMPATIBLE_COLUMN_TYPE`, `INVALID_ORDER_BY`, `INVALID_ANALYTICS_REQUEST`, `DATASET_NOT_AUTHORIZED`, `QUERY_EXECUTION_ERROR`, `QUERY_TIMEOUT`.

### Tool 5: `compare_datasets`

- **Purpose:** Compare a compatible metric or grouped category across 2–5 authorized datasets, returning long-format rows.
- **Input:** `dataset_ids` (required, 2–5), `metric` (`count|sum|avg|min|max|median`, default `count`), optional `column`, optional `group_by` or datetime `date_column` + `date_grain`, `filters` (max 10), `limit` (1–100, default 30).
- **Output:** `{ dataset_ids, metric, columns: ["dataset_id", "dataset", "category", "value"], rows: [...], row_count, truncated, assumptions }`. Missing categories are not imputed; `category` is `"all"` without grouping.
- **Errors:** `DATASET_NOT_AUTHORIZED`, `COLUMN_NOT_FOUND`, `INCOMPATIBLE_COLUMN_TYPE`, `INVALID_ANALYTICS_REQUEST`, `QUERY_TIMEOUT`.

### Tool 6: `execute_readonly_sql`

- **Purpose:** Execute one read-only analytical SQL query against one selected dataset's materialized DuckDB table.
- **Input:** `{ "sql": "SELECT ...", "dataset_id": "optional-uuid" }` (`sql` 1–10000 chars).
- **Validation & execution:** SQLGlot parse (`duckdb` dialect); exactly one statement; root must be `SELECT`/`UNION`/`INTERSECT`/`EXCEPT`; forbids DDL/DML/`COPY`/`ATTACH`/`DETACH`/`INSTALL`/`SET`/`PRAGMA`/`CALL`-style nodes, multiple statements, placeholders in raw SQL, cross-schema/catalog references, table functions/external sources, unauthorized relations, and blocked functions/prefixes/suffixes (`read_*`, `glob`, `getenv`, `current_setting`, `httpfs`, `query`, `sqlite_*`, `parquet_*`, `postgres_*`, `mysql_*`, `iceberg_*`, `delta_*`, etc.). Only the dataset's `relation_name` and CTE aliases are allowed. Executes on a read-only DuckDB connection configured with `enable_external_access=False`, `memory_limit=512MB`, `threads=2`; enforces `QUERY_TIMEOUT_SECONDS` via connection interrupt and fetches `MAX_QUERY_ROWS + 1` to report truncation accurately.
- **Output:** `{ dataset_id, columns: [names], rows: [{col: value}], row_count, truncated, assumptions }`.
- **Errors:** `UNSAFE_QUERY`, `QUERY_EXECUTION_ERROR`, `QUERY_TIMEOUT`, `DATASET_NOT_FOUND`, `DATASET_NOT_AUTHORIZED`, `NO_DATASET_CONTEXT`.

### Tool 7: `detect_anomalies`

- **Purpose:** Detect heuristic anomalies using numeric IQR/z-score outliers, persisted missing values, and rare low-cardinality categorical values.
- **Input:** optional `dataset_id`, optional `columns` (max 30), optional `methods` subset of `iqr|zscore|missing|category_frequency`, `iqr_multiplier` (0.5–5.0, default 1.5), `zscore_threshold` (1.0–10.0, default 3.0), `rare_category_ratio` (0.001–0.5, default 0.05), `limit` (1–20, default 5 per method/column).
- **Output:** `{ dataset_id, findings, finding_count, assumptions, limitations }`.
- **Errors:** `COLUMN_NOT_FOUND`, `INCOMPATIBLE_COLUMN_TYPE`, `DATASET_NOT_AUTHORIZED`, `QUERY_TIMEOUT`.

### Tool 8: `generate_chart_data`

- **Purpose:** Generate validated, bounded structured data for frontend charts.
- **Input:** optional `dataset_id`, `chart_type` (`bar|line|pie|scatter|histogram`), `title` (1–120 chars), `x_column`, optional `y_column`, optional `aggregation` (`count|sum|avg|min|max|median`), optional datetime `date_grain`, `filters` (max 10), `limit` (1–50, default 20), `bins` (2–50, default 10), `sort` (`asc|desc|none`).
- **Behavior:** `histogram` requires numeric `x_column` and equal-width bins over non-null values (empty bins omitted); `scatter` requires numeric `x_column`/`y_column` and bounded raw rows; `bar`/`line`/`pie` aggregate by `x_column` (or date grain) with `y_column` metric (default `count`, numeric required for `sum/avg/median/min/max` when `y_column` given).
- **Output:** `{ dataset_id, chart_type, title, x_label, y_label, series: [{ name, data: [{x, y}] }], data: [{x, y}], truncated, assumptions, limitations }`. The orchestrator persists this as bounded `chart_data` (max 200 points).
- **Errors:** `COLUMN_NOT_FOUND`, `INCOMPATIBLE_COLUMN_TYPE`, `INVALID_ANALYTICS_REQUEST`, `DATASET_NOT_AUTHORIZED`, `QUERY_TIMEOUT`.

---

## Related Documents

- [AI Agent Design](agent-design.md) — Orchestrator loop, budgets, and failure handling
- [Security Specification](../engineering/security.md) — SQL AST validation and DuckDB isolation details
- [Data Flow](../architecture/data-flow.md) — End-to-end Copilot request flow
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
- [ADR-0007: Phase 3 Copilot, Session & SQL Guardrails](../decisions/0007-phase-3-copilot-session-sql-guardrails.md)
