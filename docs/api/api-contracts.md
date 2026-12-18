# API Contracts

> **Status:** Implemented and verified offline for Health (Phase 1), Datasets (Phase 2 CSV-only), Dataset Analytics Helpers, Analysis Sessions, Copilot Messages, and Direct Session SQL (Phase 3). Live Gemini calls are unverified without `GEMINI_API_KEY`; missing key returns `501 AI_PROVIDER_NOT_CONFIGURED`. Follows [AGENTS.md](../../AGENTS.md#9-api-design-principles) and [docs/api/README.md](README.md).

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

## 3. Dataset Endpoints (`/api/v1/datasets`) — Implemented (Phase 2, CSV-only)

> **Phase 2 scope:** CSV uploads only (see [ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)). Parquet is deferred. Dataset detail returns schema metadata and summary statistics only; bounded sample rows are served separately by `GET /api/v1/datasets/{dataset_id}/sample`.

### Shared Dataset Schemas

```json
// DatasetSummaryResponse
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "filename": "sales.csv",
  "file_size": 2048,
  "row_count": 3,
  "column_count": 2,
  "created_at": "2026-12-17T18:00:00Z",
  "updated_at": "2026-12-17T18:00:00Z"
}
```

`DatasetDetailResponse` extends the summary with `columns` and `profile`:

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "filename": "sales.csv",
  "file_size": 2048,
  "row_count": 3,
  "column_count": 2,
  "created_at": "2026-12-17T18:00:00Z",
  "updated_at": "2026-12-17T18:00:00Z",
  "columns": [
    { "name": "region", "dtype": "object", "semantic_type": "categorical" },
    { "name": "amount", "dtype": "float64", "semantic_type": "numeric" }
  ],
  "profile": {
    "row_count": 3,
    "column_count": 2,
    "duplicate_row_count": 0,
    "columns": [
      {
        "name": "region",
        "dtype": "object",
        "semantic_type": "categorical",
        "missing_count": 0,
        "missing_percentage": 0.0,
        "unique_count": 2,
        "date_like": false,
        "numeric_stats": null,
        "categorical_stats": {
          "unique_count": 2,
          "top_values": [
            { "value": "West", "count": 2 },
            { "value": "East", "count": 1 }
          ]
        }
      },
      {
        "name": "amount",
        "dtype": "float64",
        "semantic_type": "numeric",
        "missing_count": 1,
        "missing_percentage": 33.33,
        "unique_count": 2,
        "date_like": false,
        "numeric_stats": {
          "min": 10.5,
          "max": 20.0,
          "mean": 15.25,
          "median": 15.25,
          "std": 6.72
        },
        "categorical_stats": null
      }
    ]
  }
}
```

- `semantic_type` is one of `numeric`, `categorical`, `datetime`, `boolean`.
- `top_values` is capped at 5 most frequent non-null values; values are JSON scalars or `null`.
- Numeric stats are `null` when a column has no finite numeric values.
- Internal storage paths and stored filenames are never exposed in API responses.

### `POST /api/v1/datasets`
Upload, validate, profile, and register a CSV file (`multipart/form-data`).
- **Request:** `file` (required binary upload; filename must end in `.csv`; max `MAX_UPLOAD_MB`, default `50`; max `MAX_DATASET_ROWS` rows, default `200000`; max `MAX_DATASET_COLUMNS` columns, default `200`).
- **Ingestion behavior:** Streams chunks while enforcing the byte limit, decodes UTF-8 (with BOM support), Windows-1252, or Latin-1, sniffs delimiters (`,`, `;`, tab, `|`), rejects binary/control characters, empty files, malformed/ragged rows, empty or duplicate headers, and row/column limit violations. Files are stored under `UPLOAD_DIR/<uuid>.csv` and materialized into DuckDB as `ds_<uuid_hex>`.
- **Response `201 Created`:** `DatasetDetailResponse` (see above).
- **Errors:**
  - `413 PAYLOAD_TOO_LARGE` — `details: { "max_upload_mb": <int> }`
  - `415 UNSUPPORTED_MEDIA_TYPE` — non-`.csv` filename (including `.parquet`) or missing filename
  - `422 INVALID_DATASET_FILE` — empty file, undecodable/binary content, malformed CSV structure, empty/duplicate header, or row/column limit exceeded
  - `422 VALIDATION_ERROR` — missing `file` form field

### `GET /api/v1/datasets`
List registered datasets with pagination, ordered newest first.
- **Query Params:** `limit` (default `20`, `1`–`100`), `offset` (default `0`, `>= 0`).
- **Response `200 OK`:**
  ```json
  {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "filename": "sales.csv",
        "file_size": 2048,
        "row_count": 3,
        "column_count": 2,
        "created_at": "2026-12-17T18:00:00Z",
        "updated_at": "2026-12-17T18:00:00Z"
      }
    ],
    "total": 1,
    "limit": 20,
    "offset": 0
  }
  ```
- **Errors:** `422 VALIDATION_ERROR` for out-of-range pagination parameters.

### `GET /api/v1/datasets/{dataset_id}`
Retrieve dataset metadata, inferred schema, and profiling results.
- **Path Param:** `dataset_id` (UUID).
- **Response `200 OK`:** `DatasetDetailResponse` (see above).
- **Errors:** `404 DATASET_NOT_FOUND` (`details: { "dataset_id": "<uuid>" }`), `422 VALIDATION_ERROR` for malformed UUID.

### `DELETE /api/v1/datasets/{dataset_id}`
Delete dataset metadata, stored upload file, and materialized DuckDB table.
- **Path Param:** `dataset_id` (UUID).
- **Response:** `204 No Content` (empty body).
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR` for malformed UUID.

---

## 4. Dataset Analytics Helpers (`/api/v1/datasets/{dataset_id}`) — Implemented (Phase 3)

### `GET /api/v1/datasets/{dataset_id}/schema`
Return schema metadata for one dataset.
- **Response `200 OK`:**
  ```json
  {
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
    "filename": "sales.csv",
    "relation_name": "ds_550e8400e29b41d4a716446655440000",
    "row_count": 3,
    "column_count": 2,
    "columns": [
      { "name": "region", "dtype": "object", "semantic_type": "categorical" },
      { "name": "amount", "dtype": "float64", "semantic_type": "numeric" }
    ]
  }
  ```
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR`.

### `GET /api/v1/datasets/{dataset_id}/profile`
Return dataset metadata and its computed profile (`dataset_id`, `filename`, `row_count`, `column_count`, `profile`).

### `GET /api/v1/datasets/{dataset_id}/sample`
Return the first rows of a dataset through the read-only DuckDB runner (used by the Datasets page preview).
- **Query:** `limit` (integer, `1`–`20`, default `10`); the effective limit is also capped by `MAX_PREVIEW_ROWS`.
- **Response `200 OK`:**
  ```json
  {
    "dataset_id": "...",
    "columns": ["order_id", "region", "amount"],
    "rows": [{ "order_id": 1, "region": "West", "amount": 10.0 }],
    "row_count": 1,
    "truncated": false
  }
  ```
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR` (limit out of range or malformed ID), `504 QUERY_TIMEOUT`.

### `POST /api/v1/datasets/{dataset_id}/analyze`
Run a direct structured analytics operation without the LLM.
- **Request:**
  ```json
  {
    "analysis_type": "aggregate",
    "parameters": {
      "group_by": ["region"],
      "metrics": [{ "column": "amount", "operation": "sum", "output_name": "total_sales" }],
      "limit": 10
    }
  }
  ```
- `analysis_type` is one of `aggregate`, `anomalies`, `chart`; `parameters` are validated with the corresponding analytical request schema.
- **Response `200 OK`:** `{ "dataset_id": "...", "analysis_type": "aggregate", "result": { ... } }`
- **Errors:** `404 DATASET_NOT_FOUND`, `422 INVALID_ANALYTICS_REQUEST` / `COLUMN_NOT_FOUND` / `INCOMPATIBLE_COLUMN_TYPE` / `INVALID_ORDER_BY`, `400 QUERY_EXECUTION_ERROR`, `504 QUERY_TIMEOUT`.

---

## 5. Analysis Session Endpoints (`/api/v1/sessions`) — Implemented (Phase 3)

Session context is a `dataset_ids` list (up to 10 unique dataset IDs; all must exist). A session may be created with no datasets, and message/SQL requests that need data return `422 NO_DATASET_CONTEXT` until context is attached.

### Shared Session Schemas

- `SessionSummaryResponse`: `id`, `title`, `dataset_ids`, `message_count`, `created_at`, `updated_at`.
- `SessionDetailResponse`: `id`, `title`, `dataset_ids`, `messages`, `created_at`, `updated_at`.
- `ChatMessageResponse`: `id`, `session_id`, `role` (`user` | `assistant`), `content`, optional `tool_calls`, `tool_results`, `chart_data`, `table_data`, `assumptions`, `limitations`, and `created_at`.

`tool_calls` entries are bounded `{id, name, arguments}` records (oversized arguments are stored as `{"_truncated": true, "preview": "..."}`). `tool_results` entries are `{name, status, summary, error_code, error_message}`. `table_data` is `{dataset_id, columns, rows, row_count, truncated}`; `chart_data` is `{dataset_id, chart_type, title, x_label, y_label, series, data, truncated}`.

### `POST /api/v1/sessions`
Create a new analysis session with optional title and dataset context.
- **Request:**
  ```json
  {
    "title": "Q4 Regional Revenue Exploration",
    "dataset_ids": ["550e8400-e29b-41d4-a716-446655440000"]
  }
  ```
- **Response `201 Created`:** `SessionDetailResponse` with ordered `messages` (`[]` for new sessions).
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR`.

### `GET /api/v1/sessions`
List sessions ordered by most recent activity.
- **Query Params:** `limit` (default `20`, `1`–`100`), `offset` (default `0`, `>= 0`).
- **Response `200 OK`:** `{ "items": [SessionSummaryResponse], "total": 1, "limit": 20, "offset": 0 }`

### `GET /api/v1/sessions/{session_id}`
Return session metadata and messages ordered by `created_at`.
- **Errors:** `404 SESSION_NOT_FOUND`, `422 VALIDATION_ERROR` for malformed UUID.

### `PATCH /api/v1/sessions/{session_id}`
Update `title` and/or `dataset_ids`.
- **Response `200 OK`:** `SessionDetailResponse`.
- **Errors:** `404 SESSION_NOT_FOUND` / `DATASET_NOT_FOUND`, `422 VALIDATION_ERROR`.

### `DELETE /api/v1/sessions/{session_id}`
Delete a session and its cascaded messages.
- **Response:** `204 No Content`.
- **Errors:** `404 SESSION_NOT_FOUND`.

---

## 6. Copilot Messages & Direct SQL (`/api/v1/sessions/{session_id}`) — Implemented (Phase 3)

### `POST /api/v1/sessions/{session_id}/messages`
Submit a natural-language question to the bounded Copilot orchestrator.
- **Request:**
  ```json
  {
    "content": "Which top 5 regions had the highest total sales?",
    "dataset_ids": ["550e8400-e29b-41d4-a716-446655440000"]
  }
  ```
  `content` is trimmed, non-blank, and 1–4000 characters. Optional `dataset_ids` (up to 10) temporarily overrides and persists the session's dataset context.
- **Response `200 OK`:**
  ```json
  {
    "session": { "...": "SessionDetailResponse including the persisted exchange" },
    "user_message": { "...": "ChatMessageResponse" },
    "assistant_message": {
      "id": "msg_02",
      "session_id": "9f8c7b6a-1111-4222-8333-444455556666",
      "role": "assistant",
      "content": "West led total sales, followed by East.",
      "tool_calls": [
        { "id": "call_1", "name": "execute_readonly_sql", "arguments": { "sql": "SELECT ..." } }
      ],
      "tool_results": [
        { "name": "execute_readonly_sql", "status": "success", "summary": "Executed read-only SQL returning 2 row(s).", "error_code": null, "error_message": null }
      ],
      "table_data": {
        "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
        "columns": ["region", "total_sales"],
        "rows": [{ "region": "West", "total_sales": 128400.5 }],
        "row_count": 1,
        "truncated": false
      },
      "chart_data": null,
      "assumptions": [],
      "limitations": [],
      "created_at": "2026-12-17T18:06:00Z"
    }
  }
  ```
- **Errors:** `403 DATASET_NOT_AUTHORIZED`, `404 SESSION_NOT_FOUND`, `404 DATASET_NOT_FOUND`, `422 NO_DATASET_CONTEXT` / `INVALID_ANALYTICS_REQUEST` / `VALIDATION_ERROR`, `429 AI_RATE_LIMITED`, `501 AI_PROVIDER_NOT_CONFIGURED` (missing `GEMINI_API_KEY`), `502 AI_PROVIDER_ERROR` / `AI_INVALID_OUTPUT` / `AI_STEP_LIMIT_EXCEEDED`, `504 QUERY_TIMEOUT`.

### `POST /api/v1/sessions/{session_id}/sql`
Execute direct user-supplied/edited read-only SQL against a dataset authorized in the session (bypasses the LLM).
- **Request:**
  ```json
  {
    "sql": "SELECT region, COUNT(*) AS orders FROM ds_550e8400e29b41d4a716446655440000 GROUP BY region",
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000"
  }
  ```
  `sql` is trimmed, non-blank, and 1–10000 characters. If `dataset_id` is omitted, the first dataset in session context is used.
- **Response `200 OK`:**
  ```json
  {
    "session_id": "9f8c7b6a-1111-4222-8333-444455556666",
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
    "sql": "SELECT region, COUNT(*) AS orders FROM ds_550e8400e29b41d4a716446655440000 GROUP BY region",
    "columns": ["region", "orders"],
    "rows": [{ "region": "West", "orders": 4200 }, { "region": "East", "orders": 3800 }],
    "row_count": 2,
    "truncated": false,
    "duration_ms": 8,
    "assumptions": ["Only the selected dataset's read-only table is accessible to this query."]
  }
  ```
- **Errors:** `403 DATASET_NOT_AUTHORIZED`, `404 SESSION_NOT_FOUND` / `DATASET_NOT_FOUND`, `422 NO_DATASET_CONTEXT` / `UNSAFE_QUERY` / `VALIDATION_ERROR`, `400 QUERY_EXECUTION_ERROR`, `504 QUERY_TIMEOUT`.

---

## 7. System Endpoint — Implemented (workspace merge)

### `GET /api/v1/system`
Non-secret runtime configuration for the Settings page. The API key is never returned.
```json
{
  "app_name": "Data Analyst Copilot API", "version": "0.1.0", "environment": "development",
  "llm_provider": "gemini", "llm_model": "gemini-2.5-flash", "ai_enabled": true,
  "max_upload_mb": 50, "max_query_rows": 1000, "max_dataset_rows": 200000, "max_dataset_columns": 200
}
```
`ai_enabled` is `true` when `LLM_PROVIDER=gemini` and `GEMINI_API_KEY` is non-blank (same rule as the provider factory).

> **Date grains:** aggregate and chart results grouped by `date_grain` return bucket keys as ISO dates (e.g. `"2026-01-01"`) on every supported DuckDB version.

## Related Documents

- [API Overview](README.md) | [Data Flow](../architecture/data-flow.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [Security Specification](../engineering/security.md)
