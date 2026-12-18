# Analytical Tool Registry

> **Status:** **Implemented (2026-12-18)** in `backend/app/ai/tools/registry.py`. As built, tools are multi-dataset: each takes a `dataset_id` that must be selected in the session, `run_readonly_sql` may reference any selected dataset's table, and a fifth tool `create_chart` (dataset_id, chart_type, x_field, y_field, aggregation, time_grain, title) produces a chart computed by the chart service. Follows [ADR-0005](../decisions/0005-controlled-tool-execution.md).

---

## 1. Registry Principles

- **Explicit Allowlist:** Only tools statically registered in `backend/app/ai/tool_registry.py` can be invoked by the agent orchestrator. Dynamic tool loading or arbitrary Python code execution is prohibited.
- **Session-Scoped Binding:** `dataset_id` and its registered DuckDB relation (`ds_<uuid_hex>`) are injected by the server context—the LLM cannot override `dataset_id` to access another dataset or arbitrary filesystem paths.
- **Strict Pydantic Validation:** Every tool input and output conforms to a Pydantic v2 schema.

---

## 2. Registered Tools

### Tool 1: `get_dataset_schema`

- **Purpose:** Retrieve the active dataset's table relation name, row/column counts, column names, DuckDB types, and null percentages.
- **Permissions:** Read-only metadata lookup scoped to the current session's `dataset_id` (reads cached metadata from SQLite).
- **Input Schema:**
  ```json
  {
    "type": "object",
    "properties": {},
    "additionalProperties": false
  }
  ```
- **Output Schema:**
  ```json
  {
    "relation_name": "ds_a1b2c3d4...",
    "row_count": 12500,
    "column_count": 8,
    "columns": [
      {
        "name": "order_date",
        "dtype": "DATE",
        "null_count": 0,
        "distinct_count": 365
      }
    ]
  }
  ```
- **Error Cases:**
  - `DATASET_NOT_FOUND` — Dataset record missing or deleted mid-session.

---

### Tool 2: `profile_column`

- **Purpose:** Compute detailed summary statistics for a single column (numeric min/max/mean/median/std, or categorical top-k frequencies) using DuckDB/Pandas.
- **Permissions:** Read-only analytical aggregation on a single validated column identifier belonging to the active dataset.
- **Input Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "column_name": { "type": "string", "minLength": 1, "maxLength": 255 },
      "top_k": { "type": "integer", "minimum": 1, "maximum": 20, "default": 10 }
    },
    "required": ["column_name"],
    "additionalProperties": false
  }
  ```
- **Output Schema:**
  ```json
  {
    "column_name": "region",
    "dtype": "VARCHAR",
    "null_count": 4,
    "distinct_count": 5,
    "numeric_stats": null,
    "top_values": [
      { "value": "West", "count": 4200 },
      { "value": "East", "count": 3800 }
    ]
  }
  ```
- **Error Cases:**
  - `COLUMN_NOT_FOUND` — `column_name` does not exist in the dataset schema.
  - `VALIDATION_ERROR` — `top_k` out of range or invalid argument types.
  - `QUERY_TIMEOUT` — Profiling exceeded `QUERY_TIMEOUT_SECONDS`.

---

### Tool 3: `sample_rows`

- **Purpose:** Fetch a small sample of rows from the active dataset to inspect formatting (e.g., date strings, currency symbols) before writing SQL.
- **Permissions:** Read-only `SELECT` over the bound dataset relation; hard-capped at `limit <= 20` rows; returned values wrapped as untrusted data in LLM context.
- **Input Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "columns": {
        "type": "array",
        "items": { "type": "string" },
        "minItems": 1,
        "maxItems": 30
      },
      "limit": { "type": "integer", "minimum": 1, "maximum": 20, "default": 5 }
    },
    "additionalProperties": false
  }
  ```
- **Output Schema:**
  ```json
  {
    "columns": ["order_id", "order_date", "amount"],
    "rows": [
      [1001, "2026-01-05", 149.5]
    ],
    "row_count": 1
  }
  ```
- **Error Cases:**
  - `COLUMN_NOT_FOUND` — Requested column does not exist in schema.
  - `VALIDATION_ERROR` — `limit` exceeds `20` or empty `columns` array.

---

### Tool 4: `run_readonly_sql`

- **Purpose:** Execute an analytical SQL query against the active dataset in DuckDB.
- **Permissions:**
  - Read-only `SELECT` or `WITH` single statement only (verified by `SQLSafetyValidator`).
  - Only references the active session's registered relation (`ds_<uuid_hex>`).
  - Forbidden: `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `COPY`, `ATTACH`, `DETACH`, `INSTALL`, `LOAD`, `PRAGMA`, `CALL`, multiple statements, and external file table functions (`read_csv`, `read_parquet`, `httpfs`, etc.).
  - Enforces `QUERY_TIMEOUT_SECONDS` and `MAX_QUERY_ROWS` cap.
- **Input Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "sql": { "type": "string", "minLength": 1, "maxLength": 10000 }
    },
    "required": ["sql"],
    "additionalProperties": false
  }
  ```
- **Output Schema:**
  ```json
  {
    "executed_sql": "SELECT region, SUM(amount) AS total_sales FROM ds_... GROUP BY region ORDER BY total_sales DESC",
    "columns": [
      { "name": "region", "dtype": "VARCHAR" },
      { "name": "total_sales", "dtype": "DOUBLE" }
    ],
    "rows": [
      ["West", 128400.5],
      ["East", 115200.0]
    ],
    "row_count": 2,
    "truncated": false,
    "duration_ms": 14
  }
  ```
- **Error Cases:**
  - `UNSAFE_QUERY` — Rejected by `SQLSafetyValidator` (disallowed statement, multi-statement, or unauthorized relation/function).
  - `QUERY_EXECUTION_ERROR` — DuckDB syntax or binder error (e.g., unknown column).
  - `QUERY_TIMEOUT` — Query interrupted after `QUERY_TIMEOUT_SECONDS`.

---

### Tool 5: `recommend_chart`

- **Purpose:** Validate and emit a declarative visualization specification (`ChartSpec`) matching the schema of a prior `run_readonly_sql` result for frontend rendering.
- **Permissions:** Pure metadata/spec validator; executes zero SQL or code and only accepts columns present in the last successful query result.
- **Input Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "chart_type": { "type": "string", "enum": ["bar", "line", "scatter", "pie"] },
      "title": { "type": "string", "minLength": 1, "maxLength": 120 },
      "x_field": { "type": "string" },
      "y_field": { "type": "string" },
      "series_field": { "type": ["string", "null"] }
    },
    "required": ["chart_type", "title", "x_field", "y_field"],
    "additionalProperties": false
  }
  ```
- **Output Schema:**
  ```json
  {
    "valid": true,
    "chart_spec": {
      "chart_type": "bar",
      "title": "Total Sales by Region",
      "x_field": "region",
      "y_field": "total_sales",
      "series_field": null
    }
  }
  ```
- **Error Cases:**
  - `INVALID_CHART_SPEC` — Referenced `x_field`, `y_field`, or `series_field` is absent from the latest query result columns, or no tabular query result exists yet in the current turn.

---

## Related Documents

- [AI Agent Design](agent-design.md) — Orchestrator loop, budgets, and failure handling
- [Security Specification](../engineering/security.md) — SQL AST validation and DuckDB isolation details
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
