# API Contracts

> **Status:** Health, Datasets (§3), Charts & Quality (§3), Sessions (§4), Copilot queries and history (§5, Gemini) and System (§6) are **implemented**. `POST /sessions/{id}/sql` and `DELETE /sessions/{id}` remain **planned**. Follows [AGENTS.md](../../AGENTS.md#9-api-design-principles) and [docs/api/README.md](README.md).

---

## 1. Global Conventions

- **Base URL Prefix:** `/api/v1` (except unversioned `/health` and `/ready`).
- **Identifiers:** UUID v4 strings (`"550e8400-e29b-41d4-a716-446655440000"`).
- **Timestamps:** ISO-8601 UTC strings (`"2026-12-17T18:00:00Z"`).
- **Pagination:** `limit` (default `20`, max `100`) and `offset` (default `0`).
- **Standard Error Envelope (`4xx` / `5xx`):**
  ```json
  {
    "error": {
      "code": "DATASET_NOT_FOUND",
      "message": "Dataset was not found.",
      "details": null
    },
    "request_id": "req_01J..."
  }
  ```

---

## 2. Operational & Health Endpoints (Implemented)

### `GET /api/v1/health`
Primary versioned health endpoint consumed by the frontend workspace and Docker healthcheck.
- **Response `200 OK`:**
  ```json
  {
    "status": "ok",
    "service": "Data Analyst Copilot API",
    "version": "0.1.0",
    "environment": "development",
    "database": "ok"
  }
  ```
- **Errors:** `503 SERVICE_UNREADY` if SQLite connectivity fails.

### `GET /health`
Liveness probe indicating the FastAPI process and database check are responsive (returns the same `HealthResponse` payload).

### `GET /ready`
Readiness probe verifying SQLite connectivity and `UPLOAD_DIR` / `DUCKDB_DIR` storage directory existence.
- **Response `200 OK`:**
  ```json
  {
    "status": "ready",
    "checks": { "sqlite": "ok", "storage": "ok" }
  }
  ```
- **Error `503 Service Unavailable`:** `{ "error": { "code": "SERVICE_UNREADY", ... } }`

---

## 3. Dataset Endpoints (`/api/v1/datasets`) — Implemented

### `POST /api/v1/datasets`
Upload, validate, ingest (DuckDB → Parquet) and profile **one CSV file** (`multipart/form-data`, field `file`).
Clients upload several files by sending one request per file, so each file succeeds or fails independently.
- **Validation:** `.csv` extension; content type in `text/csv`, `application/csv`, `text/x-csv`, `application/x-csv`, `text/comma-separated-values`, `text/x-comma-separated-values`, `text/plain`, `application/vnd.ms-excel`, `application/octet-stream` (or empty); size ≤ `MAX_UPLOAD_MB`; at least one data row. Stored under server-generated UUID names (the client filename is never used as a path).
- **Response `201 Created`:** `DatasetDetail` (see `GET /{dataset_id}`).
- **Errors:** `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`, `422 INVALID_DATASET_FILE` (unparseable, empty, or header-only).
- Parquet upload is **not** supported yet.

### `GET /api/v1/datasets?limit=20&offset=0`
`limit` 1–100. Newest first.
```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "sales_2026",
      "original_filename": "sales_2026.csv",
      "file_format": "csv",
      "file_size_bytes": 1048576,
      "row_count": 12500,
      "column_count": 6,
      "created_at": "2026-12-17T18:00:00Z",
      "updated_at": "2026-12-17T18:00:00Z"
    }
  ],
  "total": 1, "limit": 20, "offset": 0
}
```

### `GET /api/v1/datasets/{dataset_id}`
Summary fields plus the column profile (computed at upload) and up to 20 sample rows.
```json
{
  "...summary fields": "...",
  "columns": [
    { "name": "amount", "dtype": "DOUBLE", "kind": "numeric", "null_count": 0,
      "distinct_count": 940, "min": 5.0, "max": 4999.0, "mean": 182.4 },
    { "name": "region", "dtype": "VARCHAR", "kind": "text", "null_count": 4,
      "distinct_count": 5, "min": null, "max": null, "mean": null }
  ],
  "sample_rows": [[1001, 149.5]]
}
```
`kind` is one of `numeric | temporal | boolean | text` (`DATE`/`TIMESTAMP*` are temporal; time-of-day `TIME` is `text`). `min`/`max` are set for numeric and temporal columns only.
- **Errors:** `404 DATASET_NOT_FOUND`.

### `DELETE /api/v1/datasets/{dataset_id}`
Deletes metadata and stored files; the dataset is removed from every session selection (and cleared as a session's active dataset). `204 No Content`; `404 DATASET_NOT_FOUND`.

### `GET /api/v1/datasets/{dataset_id}/quality`
Measured data-quality report (every value is computed from the stored data).
```json
{
  "dataset_id": "...", "dataset_name": "sales",
  "row_count": 6, "column_count": 3,
  "duplicate_row_count": 1,
  "missing_cell_count": 3, "missing_cell_pct": 16.67,
  "columns": [
    { "name": "v", "dtype": "BIGINT", "kind": "numeric", "null_count": 0, "null_pct": 0.0,
      "distinct_count": 5, "outlier_count": 1, "lower_bound": 7.0, "upper_bound": 16.0 },
    { "name": "note", "dtype": "VARCHAR", "kind": "text", "null_count": 3, "null_pct": 50.0,
      "distinct_count": 2, "outlier_count": null, "lower_bound": null, "upper_bound": null }
  ],
  "findings": [
    { "kind": "iqr_outliers", "severity": "warning", "column": "v", "count": 1,
      "message": "1 value(s) in 'v' fall outside the 1.5×IQR range [7, 16]." }
  ]
}
```
Finding kinds: `duplicate_rows`, `empty_column` (critical), `high_missing` (≥ 20 % null), `constant_column`, `iqr_outliers` (Tukey 1.5×IQR fences, numeric columns only). Outlier fields are `null` for non-numeric columns.

### `POST /api/v1/datasets/{dataset_id}/charts`
Compute chart data for a declarative spec. Column names are validated against the dataset profile and quoted; no client SQL is accepted.
- **Request (`extra` keys forbidden):**
  ```json
  {
    "chart_type": "bar | line | pie | scatter | histogram",
    "x_field": "category",
    "y_field": "revenue",
    "denominator_field": null,
    "aggregation": "sum | avg | count | min | max | ratio",
    "time_grain": "day | week | month | quarter | year | null",
    "bins": 20,
    "limit": 20,
    "title": null
  }
  ```
  Rules: `scatter` needs numeric `x_field` and `y_field`; `histogram` needs numeric `x_field`; `time_grain` needs a temporal `x_field`; `ratio` = `SUM(y_field) / SUM(denominator_field)` (e.g. ROAS); non-`count` aggregations need a numeric `y_field`.
- **Response `200 OK`:**
  ```json
  {
    "chart_type": "line", "title": "Monthly Total Revenue trend",
    "dataset_id": "...", "dataset_name": "sales",
    "x_field": "order_date", "y_field": "revenue",
    "x_label": "Order date", "y_label": "Total Revenue",
    "data": [{ "x": "2026-01", "y": 12840.0 }],
    "truncated": false,
    "spec": { "...": "the validated request" },
    "rationale": null
  }
  ```
  Time series keep the **most recent** `limit` buckets, returned oldest first. Line charts over a non-temporal `x` are ordered by `x`; bar/pie by value (largest first). Bar/pie/line `x` is the category or time bucket; histogram `x` is the bin label and `y` the count; scatter `x`/`y` are numbers (capped at `limit`, max 500).
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR`, `422 INVALID_CHART_REQUEST`, `400 QUERY_EXECUTION_ERROR`.

### `GET /api/v1/datasets/{dataset_id}/charts/suggestions`
Up to 8 charts chosen from the dataset's profile and computed from its data: monthly trend of the main measure, totals by up to two categorical columns, share pie (≤ 8 categories), measure histogram, spend-vs-measure scatter and monthly `measure / spend` ratio (ROAS) when spend-like and date columns exist. Columns named like IDs (`id`, `*_id`, `*_key`) are excluded as measures.
- **Response:** `{ "dataset_id": "...", "dataset_name": "...", "charts": [ChartResponse with "rationale"] }`.

---

## 4. Analysis Session Endpoints (`/api/v1/sessions`) — Implemented

A session holds the **selected datasets** (ordered) and the **active dataset** used as analysis context. The selection is the authorization boundary for queries.

### `POST /api/v1/sessions`
```json
{ "title": "Analysis workspace", "dataset_ids": ["<id-a>", "<id-b>"], "active_dataset_id": "<id-b>" }
```
All fields optional. Duplicate IDs are removed. If `active_dataset_id` is omitted, the first selected dataset becomes active.
- **Response `201`:** `SessionResponse`
  ```json
  {
    "id": "9f8c7b6a-1111-4222-8333-444455556666",
    "title": "Analysis workspace",
    "dataset_ids": ["<id-a>", "<id-b>"],
    "active_dataset_id": "<id-b>",
    "created_at": "2026-12-17T18:05:00Z",
    "updated_at": "2026-12-17T18:05:00Z"
  }
  ```
- **Errors:** `404 DATASET_NOT_FOUND` (unknown ID), `403 DATASET_NOT_IN_SESSION` (active dataset not in `dataset_ids`), `422 VALIDATION_ERROR`.

### `GET /api/v1/sessions?limit=20&offset=0`
Most recently updated first. `{ "items": [SessionResponse], "total", "limit", "offset" }`.

### `GET /api/v1/sessions/{session_id}`
`SessionResponse`; `404 SESSION_NOT_FOUND`. Message history is **not** persisted yet.

### `PUT /api/v1/sessions/{session_id}/datasets`
At most 50 `dataset_ids` (the UI caps selections at 50). Clients must not send overlapping updates; the frontend serializes them.

Replace the selection: `{ "dataset_ids": [...], "active_dataset_id": "..." | null }`. Same validation and errors as create, plus `404 SESSION_NOT_FOUND`.

### `DELETE /api/v1/sessions/{session_id}` — Planned
Not implemented yet.

---

## 5. Query & Copilot Endpoints (`/api/v1/sessions/{session_id}`)

### `POST /api/v1/sessions/{session_id}/queries` — Implemented
Ask a natural-language question using **every dataset selected in the session** as context. The Gemini agent may call allowlisted tools (schema, column profile, sample rows, read-only SQL across the selected tables, chart creation) for up to `MAX_AGENT_STEPS` turns; see [AI Agent Design](../ai/agent-design.md).
- **Request (`extra` keys forbidden):**
  ```json
  { "question": "Compare revenue across both files", "dataset_ids": ["<id-a>", "<id-b>"] }
  ```
  `question`: 1–2000 non-blank characters. `dataset_ids` (optional) narrows the context and **must be a subset of the session's selection**; omitted means all selected datasets.
- **Response `200 OK`:**
  ```json
  {
    "message_id": "…",
    "answer": "Search has the best ROAS (3.13), ahead of Social (2.0).",
    "model": "gemini-2.5-flash",
    "dataset_ids": ["<id-a>", "<id-b>"],
    "active_dataset_id": "<id-a>",
    "steps": 3,
    "sql": "SELECT o.channel, SUM(o.revenue) / MAX(s.spend) AS roas FROM ds_… o JOIN ds_… s USING (channel) GROUP BY 1",
    "columns": [{ "name": "channel", "dtype": "VARCHAR" }, { "name": "roas", "dtype": "DOUBLE" }],
    "rows": [["Search", 3.125], ["Social", 2.0]],
    "row_count": 2,
    "truncated": false,
    "chart": { "...": "ChartResponse (see §3) or null" },
    "chart_spec": { "dataset_id": "<id-a>", "chart_type": "bar", "x_field": "channel", "y_field": "revenue", "aggregation": "sum", "...": "ChartRequest fields" }
  }
  ```
  `sql`/`columns`/`rows` come from the **last successful** `run_readonly_sql` call (rows ≤ `MAX_QUERY_ROWS`); all are `null` if the agent ran no SQL. `chart`/`chart_spec` are `null` unless the agent created a chart. The question and answer are saved to the session's history.
- **Errors:** `404 SESSION_NOT_FOUND`, `403 DATASET_NOT_IN_SESSION`, `422 NO_DATASETS_SELECTED`, `422 VALIDATION_ERROR`, `501 AI_PROVIDER_NOT_CONFIGURED` (no/placeholder `GEMINI_API_KEY`), `429 AI_RATE_LIMITED`, `502 AI_PROVIDER_ERROR`, `502 AI_INVALID_OUTPUT`, `502 AI_STEP_LIMIT_EXCEEDED`. Unsafe or failing SQL is reported back to the model (not to the client) so it can correct itself.

### `GET /api/v1/sessions/{session_id}/messages` — Implemented
Saved conversation, oldest first (most recent 200). Each item: `id`, `role` (`user` | `assistant`), `content`, `dataset_ids`, `sql`, `columns`, `rows` (≤ 200 stored), `truncated`, `chart`, `chart_spec`, `created_at`. `404 SESSION_NOT_FOUND`.

### `DELETE /api/v1/sessions/{session_id}/messages` — Implemented
Clears the saved conversation (selection is kept). `204`; `404 SESSION_NOT_FOUND`.

### `POST /api/v1/sessions/{session_id}/sql` — Planned
Execute a user-supplied or edited read-only SQL query directly against the session's dataset (bypasses LLM, enforces `SQLSafetyValidator`).
- **Request:**
  ```json
  {
    "sql": "SELECT region, COUNT(*) AS orders FROM ds_550e8400... GROUP BY region"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "execution_id": "exec_02",
    "sql": "SELECT region, COUNT(*) AS orders FROM ds_550e8400... GROUP BY region",
    "columns": [
      { "name": "region", "dtype": "VARCHAR" },
      { "name": "orders", "dtype": "BIGINT" }
    ],
    "rows": [
      ["West", 4200],
      ["East", 3800]
    ],
    "row_count": 2,
    "truncated": false,
    "duration_ms": 8
  }
  ```
- **Errors:** `400 QUERY_EXECUTION_ERROR`, `404 SESSION_NOT_FOUND`, `422 UNSAFE_QUERY`, `504 QUERY_TIMEOUT`.

---

## 6. System Endpoint — Implemented

### `GET /api/v1/system`
Non-secret runtime configuration for the Settings page (the API key is never returned).
```json
{
  "app_name": "Data Analyst Copilot API", "version": "0.1.0", "environment": "development",
  "llm_provider": "gemini", "llm_model": "gemini-2.5-flash", "ai_enabled": false,
  "max_upload_mb": 50, "max_query_rows": 1000
}
```

---

## Related Documents

- [API Overview](README.md) | [Data Flow](../architecture/data-flow.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [Security Specification](../engineering/security.md)
