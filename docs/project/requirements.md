# Project Requirements — Data Analyst Copilot

> **Canonical Reference:** Functional and non-functional requirements for **Data Analyst Copilot**. Update this document when scope or acceptance criteria change.

---

## 1. Product Vision

Provide analysts and developers with a local-first, containerizable web application to upload tabular datasets, explore schemas and data quality profiles, ask natural-language analytical questions powered by Google Gemini, execute validated DuckDB/Pandas analyses safely, and inspect tabular/visual results alongside saved session history.

---

## 2. Functional Requirements (FR)

| ID | Capability | Description | Priority |
| :--- | :--- | :--- | :--- |
| **FR-01** | Dataset Upload & Registration | Upload CSV/Parquet files with size/type validation; store files safely and register metadata in SQLite. | P0 |
| **FR-02** | Dataset Profiling & Preview | Compute column types, row/null counts, basic statistics (Pandas/DuckDB), and return bounded sample rows. | P0 |
| **FR-03** | Dataset Management | List registered datasets, inspect details, and delete datasets (cleaning up SQLite metadata, DuckDB views, and stored files). | P0 |
| **FR-04** | Analysis Sessions | Create, list, and resume persistent analysis chat sessions tied to one or more datasets in SQLite. | P0 |
| **FR-05** | Natural-Language Querying | Submit natural-language questions; backend invokes Google Gemini with dataset schema/profile context to produce structured SQL + explanation. | P0 |
| **FR-06** | Safe SQL Execution | Validate Gemini-generated SQL (read-only `SELECT`/`WITH` only) and execute against DuckDB with timeout and row caps. | P0 |
| **FR-07** | Results & Chart Specs | Return structured query results (columns, rows, row count, truncation flag, generated SQL, summary) and optional chart specification for UI rendering. | P1 |
| **FR-08** | Direct SQL Inspection / Re-run | Allow users to inspect generated SQL and execute safe read-only edits directly against the dataset. | P1 |
| **FR-09** | Export Results | Export bounded query results as CSV/JSON. | P2 |

> **Implementation Note (Phase 2–3):** `FR-01` is implemented for CSV uploads only; Parquet ingestion is deferred ([ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)). `FR-02` implements schema inference and summary profiling, and bounded sample rows via tool/analytics helpers and `GET /api/v1/datasets/{id}/sample` (shown on the Datasets page). `FR-03` is implemented for list, detail, and delete with file/DuckDB/SQLite cleanup. `FR-04`–`FR-08` are implemented in Phase 3 and verified offline with mocked Gemini calls; live Gemini calls require `GEMINI_API_KEY`. `FR-09` export remains planned.

---

## 3. Non-Functional Requirements (NFR)

| ID | Category | Requirement |
| :--- | :--- | :--- |
| **NFR-01** | Security | `GEMINI_API_KEY` stays strictly server-side; uploads prevent path traversal; DuckDB queries disallow DDL/DML/external filesystem access. |
| **NFR-02** | Reliability & Resilience | Enforce timeouts and row caps on DuckDB queries; gracefully handle Gemini rate limits/outages with structured API error envelopes. |
| **NFR-03** | Maintainability | Clean layered backend (`routers -> services -> repositories/analytics/ai`) and feature-sliced typed React frontend per [AGENTS.md](../../AGENTS.md). |
| **NFR-04** | Testability | Deterministic `pytest` and `vitest` suites runnable offline with mocked Gemini responses. |
| **NFR-05** | Portability | Reproducible local and containerized execution via Docker (`backend`, `frontend`, Compose). |
