# API Contracts

> **Status:** Planned Contract Specification (Pre-Implementation). No endpoints exist in code yet. Follows [AGENTS.md](../../AGENTS.md#9-api-design-principles) and [docs/api/README.md](README.md).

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

## 3. Dataset Endpoints (`/api/v1/datasets`)

### `POST /api/v1/datasets`
Upload and profile a CSV or Parquet file (`multipart/form-data`).
- **Request:** `file` (required binary upload, `.csv` or `.parquet`, max `MAX_UPLOAD_MB`), `name` (optional string form field).
- **Response `201 Created`:**
  ```json
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "sales_2026",
    "original_filename": "sales_2026.csv",
    "file_format": "csv",
    "file_size_bytes": 1048576,
    "row_count": 12500,
    "column_count": 6,
    "columns": [
      { "name": "order_id", "dtype": "BIGINT", "null_count": 0, "distinct_count": 12500 },
      { "name": "region", "dtype": "VARCHAR", "null_count": 4, "distinct_count": 5 }
    ],
    "created_at": "2026-12-17T18:00:00Z",
    "updated_at": "2026-12-17T18:00:00Z"
  }
  ```
- **Errors:** `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`, `422 INVALID_DATASET_FILE`.

### `GET /api/v1/datasets`
List registered datasets with pagination.
- **Query Params:** `?limit=20&offset=0`
- **Response `200 OK`:**
  ```json
  {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "name": "sales_2026",
        "file_format": "csv",
        "file_size_bytes": 1048576,
        "row_count": 12500,
        "column_count": 6,
        "created_at": "2026-12-17T18:00:00Z"
      }
    ],
    "total": 1,
    "limit": 20,
    "offset": 0
  }
  ```

### `GET /api/v1/datasets/{dataset_id}`
Retrieve dataset metadata, column profile statistics, and a bounded sample preview (`<= 20` rows).
- **Response `200 OK`:**
  ```json
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "sales_2026",
    "original_filename": "sales_2026.csv",
    "file_format": "csv",
    "file_size_bytes": 1048576,
    "row_count": 12500,
    "column_count": 2,
    "columns": [
      {
        "name": "amount",
        "dtype": "DOUBLE",
        "null_count": 0,
        "distinct_count": 940,
        "min": 5.0,
        "max": 4999.0,
        "mean": 182.4
      }
    ],
    "sample_rows": [[1001, 149.5]],
    "created_at": "2026-12-17T18:00:00Z",
    "updated_at": "2026-12-17T18:00:00Z"
  }
  ```
- **Errors:** `404 DATASET_NOT_FOUND`.

### `DELETE /api/v1/datasets/{dataset_id}`
Delete dataset metadata, DuckDB relation, and stored upload file.
- **Response:** `204 No Content`
- **Errors:** `404 DATASET_NOT_FOUND`.

---

## 4. Analysis Session Endpoints (`/api/v1/sessions`)

### `POST /api/v1/sessions`
Create a new analysis session bound to a dataset.
- **Request:**
  ```json
  {
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Q4 Regional Revenue Exploration"
  }
  ```
- **Response `201 Created`:**
  ```json
  {
    "id": "9f8c7b6a-1111-4222-8333-444455556666",
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Q4 Regional Revenue Exploration",
    "created_at": "2026-12-17T18:05:00Z",
    "updated_at": "2026-12-17T18:05:00Z"
  }
  ```
- **Errors:** `404 DATASET_NOT_FOUND`, `422 VALIDATION_ERROR`.

### `GET /api/v1/sessions`
List analysis sessions (optionally filtered by `?dataset_id=...&limit=20&offset=0`).
- **Response `200 OK`:**
  ```json
  {
    "items": [
      {
        "id": "9f8c7b6a-1111-4222-8333-444455556666",
        "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
        "title": "Q4 Regional Revenue Exploration",
        "created_at": "2026-12-17T18:05:00Z",
        "updated_at": "2026-12-17T18:05:00Z"
      }
    ],
    "total": 1,
    "limit": 20,
    "offset": 0
  }
  ```

### `GET /api/v1/sessions/{session_id}`
Retrieve a session with its ordered messages and query execution metadata.
- **Response `200 OK`:**
  ```json
  {
    "id": "9f8c7b6a-1111-4222-8333-444455556666",
    "dataset_id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Q4 Regional Revenue Exploration",
    "messages": [
      {
        "id": "msg_01",
        "role": "user",
        "content": "What are total sales by region?",
        "execution": null,
        "created_at": "2026-12-17T18:06:00Z"
      }
    ],
    "created_at": "2026-12-17T18:05:00Z",
    "updated_at": "2026-12-17T18:06:00Z"
  }
  ```
- **Errors:** `404 SESSION_NOT_FOUND`.

### `DELETE /api/v1/sessions/{session_id}`
Delete an analysis session and its message/query history.
- **Response:** `204 No Content`
- **Errors:** `404 SESSION_NOT_FOUND`.

---

## 5. Query & Copilot Endpoints (`/api/v1/sessions/{session_id}`)

### `POST /api/v1/sessions/{session_id}/queries`
Submit a natural-language analytical question to the AI Agent Orchestrator.
- **Request:**
  ```json
  {
    "question": "Which top 5 regions had the highest total sales?"
  }
  ```
- **Response `200 OK`:**
  ```json
  {
    "message_id": "msg_02",
    "execution_id": "exec_01",
    "answer": "The West region led with $128,400.50 in total sales, followed by East at $115,200.00.",
    "sql": "SELECT region, SUM(amount) AS total_sales FROM ds_550e8400... GROUP BY region ORDER BY total_sales DESC LIMIT 5",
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
    "duration_ms": 14,
    "chart_spec": {
      "chart_type": "bar",
      "title": "Top Regions by Total Sales",
      "x_field": "region",
      "y_field": "total_sales",
      "series_field": null
    }
  }
  ```
- **Errors:** `404 SESSION_NOT_FOUND`, `422 VALIDATION_ERROR` / `UNSAFE_QUERY`, `429 AI_RATE_LIMITED`, `502 AI_PROVIDER_ERROR` / `AI_INVALID_OUTPUT`, `504 QUERY_TIMEOUT`.

### `POST /api/v1/sessions/{session_id}/sql`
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

## Related Documents

- [API Overview](README.md) | [Data Flow](../architecture/data-flow.md)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [Security Specification](../engineering/security.md)
