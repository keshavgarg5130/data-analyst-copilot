# Security Specification

> **Status:** Baseline controls implemented for uploads, dataset scoping and AI-generated SQL (`analytics/sql_safety.py`: parser-level single-SELECT check, relation allowlist, no table functions, denied functions; `analytics/sql_runner.py`: in-memory copy of selected datasets, `enable_external_access=false`, `lock_configuration=true`, row cap, interrupt timeout). Follows [AGENTS.md](../../AGENTS.md#8-security-requirements).

---

## 1. Upload Security

Uploaded dataset files represent untrusted user input and must satisfy all of the following controls:
1. **Extension & MIME Allowlist:** Only `.csv` and `.parquet` extensions with compatible MIME types (`text/csv`, `application/csv`, `application/octet-stream`, `application/vnd.apache.parquet`) are accepted; reject executables, archives, and unknown formats with `415 UNSUPPORTED_MEDIA_TYPE`.
2. **Streaming Size Limit (`MAX_UPLOAD_MB`):** Stream incoming multipart chunks and abort immediately if total bytes exceed `MAX_UPLOAD_MB * 1024 * 1024` (`413 PAYLOAD_TOO_LARGE`).
3. **Path Traversal Prevention:** Never use client-supplied `filename` in filesystem paths. Store files under `UPLOAD_DIR/<server_uuid>.<validated_ext>` and resolve canonical paths (`Path.resolve()`) to assert containment inside `UPLOAD_DIR`. Retain `original_filename` strictly as sanitized display metadata in SQLite.
4. **Structural Validation:** Verify uploaded files parse into at least one column via Pandas/DuckDB before registering; clean up temp files on failure.
5. **CSV Formula Neutralization (FR-09 Export):** When CSV export is implemented, escape leading `=`, `+`, `-`, `@` characters to mitigate spreadsheet formula injection.

---

## 2. SQL Restrictions & Validation

Both AI-generated SQL (`run_readonly_sql`) and direct user SQL (`POST /api/v1/sessions/{session_id}/sql`) must pass `SQLSafetyValidator` before touching DuckDB:
1. **Single-Statement AST Parsing:** Parse SQL with a deterministic SQL parser (e.g., `sqlglot`). Reject multi-statement batches (`;`-separated queries) unconditionally.
2. **Read-Only Statement Allowlist:** Permit **only** `SELECT` (including CTE `WITH ... SELECT`) statements. Reject `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `REPLACE`, `TRUNCATE`, `COPY`, `EXPORT`, `IMPORT`, `ATTACH`, `DETACH`, `INSTALL`, `LOAD`, `PRAGMA`, `SET`, `CALL`, and `EXEC`.
3. **Relation Scoping:** Verify every referenced table/relation in the AST matches the active session's bound DuckDB dataset view (`ds_<uuid_hex>`) or locally defined CTE aliases—block cross-dataset reads or system catalog scraping where disallowed.
4. **External I/O Function Blocklist:** Block DuckDB file/network table functions (`read_csv`, `read_csv_auto`, `read_parquet`, `read_json`, `glob`, `httpfs`, `sqlite_scan`, etc.) in user/AI SQL so queries cannot read host files or make outbound requests.
5. **SQLite Parameterization:** All SQLite operations use SQLAlchemy 2.0 bound parameters—never string interpolation.

---

## 3. Execution Isolation

- **DuckDB Sandboxing:**
  - Configure `enable_external_access = false` (or equivalent DuckDB configuration) on analytical query connections after dataset materialization.
  - Bound memory (`memory_limit`) and worker threads per configuration.
  - Enforce `QUERY_TIMEOUT_SECONDS` (interrupting runaway cross-joins) and `MAX_QUERY_ROWS` row caps.
- **No Dynamic Code Execution:** Never pass LLM output or dataset values to Python `eval()`, `exec()`, `subprocess`, or `pd.eval()`/`df.query()` with unvalidated strings.
- **Prompt Injection Defense:** Delimit untrusted dataset names, column headers, and sample rows inside explicit XML-style tags in Gemini prompts; treat all LLM output as untrusted input ([AI Agent Design](../ai/agent-design.md)).
- **XSS Protection:** Frontend renders LLM answers and cell values as escaped text/safe Markdown; `dangerouslySetInnerHTML` is prohibited ([Frontend Architecture](../architecture/frontend-architecture.md)).

---

## 4. Authentication & Network Considerations

- **Phase 1–3 Scope (Single-User Local / Trusted Network):** MVP targets local single-user workflows without user authentication ([Roadmap](../project/roadmap.md)).
- **Production / Multi-Tenant Guardrail:** Before exposing the service beyond localhost or supporting multiple users (Milestone 3), add authentication middleware (JWT/session auth), per-user `owner_id` authorization checks on `datasets` and `sessions`, and rate limiting.
- **CORS Policy:** Configure `CORS_ORIGINS` explicitly via environment settings; prohibit wildcard `*` origins with credentials.
- **Error Hygiene:** Return the standard JSON error envelope without stack traces, local file paths, or SQLite internal messages.

---

## 5. Secrets Management

- **Server-Side Only:** `GEMINI_API_KEY` is read exclusively by `backend/app/core/config.py` and never serialized into API responses, logs, error payloads, or `VITE_*` frontend variables.
- **Repository Hygiene:** `.env` files are excluded via `.gitignore`; [.env.example](../../.env.example) contains safe placeholder values only.
- **Log Redaction:** Structured logger filters/masks authorization headers, API keys, and sensitive environment variables.

---

## Related Documents

- [AGENTS.md](../../AGENTS.md#8-security-requirements)
- [AI Agent Design](../ai/agent-design.md) | [Tool Registry](../ai/tool-registry.md)
- [ADR-0002: DuckDB Analytical SQL](../decisions/0002-duckdb-analytical-sql.md)
- [ADR-0005: Controlled Tool Execution](../decisions/0005-controlled-tool-execution.md)
