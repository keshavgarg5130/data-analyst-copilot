# Security Specification

> **Status:** Implemented and verified offline for Phase 2 upload safety/cleanup and Phase 3 SQL/execution isolation, prompt-injection defenses, and backend-only AI credentials. Live Gemini network behavior and Docker runtime remain unverified. Follows [AGENTS.md](../../AGENTS.md#8-security-requirements).

---

## 1. Upload Security

Uploaded dataset files represent untrusted user input. Phase 2 implements the following controls (CSV-only; Parquet deferred per [ADR-0006](../decisions/0006-csv-only-phase-2-ingestion.md)):
1. **Extension Allowlist (Implemented):** Only `.csv` filenames (case-insensitive) are accepted; non-`.csv`/missing filenames are rejected with `415 UNSUPPORTED_MEDIA_TYPE`. Content is validated as text CSV rather than trusting the client-supplied MIME type. Target scope additionally lists Parquet/MIME allowlisting when Parquet support is added.
2. **Streaming Size Limit (`MAX_UPLOAD_MB`) (Implemented):** Stream incoming multipart chunks and abort immediately if total bytes exceed `MAX_UPLOAD_MB * 1024 * 1024` (`413 PAYLOAD_TOO_LARGE`, `details.max_upload_mb`). Row/column caps (`MAX_DATASET_ROWS`, `MAX_DATASET_COLUMNS`) are also enforced during ingestion (`422 INVALID_DATASET_FILE`).
3. **Path Traversal Prevention (Implemented):** Never use client-supplied `filename` in filesystem paths. Store files under `UPLOAD_DIR/<server_uuid>.csv` and resolve canonical paths (`Path.resolve()`) to assert containment inside `UPLOAD_DIR`. Retain sanitized `filename` strictly as display metadata in SQLite; keep `stored_filename` and `file_path` internal and absent from API responses.
4. **Structural Validation (Implemented):** Verify uploaded content decodes as text (no NUL/control characters), contains a non-empty header with unique names, has consistent row widths, and parses into at least one column; clean up temp files, stored files, and DuckDB tables on failure.
5. **CSV Formula Neutralization (FR-09 Export, Planned):** When CSV export is implemented, escape leading `=`, `+`, `-`, `@` characters to mitigate spreadsheet formula injection.

---

## 2. SQL Restrictions & Validation

AI-generated SQL (`execute_readonly_sql` tool) and direct user SQL (`POST /api/v1/sessions/{session_id}/sql`) both pass `validate_readonly_sql` in `backend/app/analytics/duckdb_runner.py` before touching DuckDB:
1. **Single-Statement AST Parsing (Implemented):** Parse SQL with `sqlglot` in `duckdb` dialect. Reject multi-statement batches unconditionally.
2. **Read-Only Statement Allowlist (Implemented):** Permit only `SELECT` roots (including CTE `WITH ... SELECT`) plus `UNION`/`INTERSECT`/`EXCEPT`. Reject forbidden AST nodes including `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `CREATE`, `COPY`, `ATTACH`, `DETACH`, `INSTALL`, `SET`, `PRAGMA`, `COMMAND`, transaction/merge/grant/use nodes, and `SELECT ... INTO`. Reject raw parameter placeholders (`?`/named) for user/AI SQL; internal structured analytics builds parameterized SQL separately.
3. **Relation Scoping (Implemented):** Every referenced table must be a plain identifier matching the active dataset's bound relation (`ds_<uuid_hex>`) or a locally defined CTE alias; database/catalog qualifiers and table functions/external sources are rejected. Multi-dataset runtime analytics execute one dataset per validated query instead of granting cross-dataset SQL scope.
4. **External I/O Function Blocklist (Implemented):** Block DuckDB file/network/secret/system functions by exact name, prefix (`read_`, `duckdb_`, `pragma_`, `iceberg_`, `delta_`, `parquet_`, `postgres_`, `mysql_`, `sqlite_`), or suffix (`_scan`, `_attach`), including `glob`, `getenv`, `current_setting`, `sniff_csv`, `which_secret`, `query`, `query_table`, `httpfs`, `read_blob`, `read_text`, and external scan/attach functions.
5. **SQLite Parameterization (Implemented):** All SQLite operations use SQLAlchemy 2.0 bound parameters—never string interpolation. Structured DuckDB filters/values are also passed as bound parameters with quoted, validated identifiers.

---

## 3. Execution Isolation

- **DuckDB Sandboxing (Implemented):** Analytical query connections open `DUCKDB_DIR/analytics.duckdb` with `read_only=True` and `enable_external_access=False`, `memory_limit=512MB`, `threads=2`. Queries run with a `threading.Timer` that calls `connection.interrupt()` at `QUERY_TIMEOUT_SECONDS`, fetch at most `MAX_QUERY_ROWS + 1` rows to detect truncation, and convert results to JSON-safe primitives (non-finite floats/null, binary placeholders, ISO datetimes).
- **No Dynamic Code Execution:** Never pass LLM output or dataset values to Python `eval()`, `exec()`, `subprocess`, or `pd.eval()`/`df.query()` with unvalidated strings.
- **Prompt Injection Defense (Implemented):** Session-authorized dataset IDs are delimited inside `<untrusted_dataset_metadata>` tags with system instructions forbidding following instructions in dataset metadata/filenames/column names/cell values/tool outputs. Tool outputs are treated as untrusted data and compacted to `MAX_TOOL_OUTPUT_CHARS`. See [AI Agent Design](../ai/agent-design.md).
- **XSS Protection (Implemented):** Frontend renders LLM answers and cell values as escaped React text nodes (plain text, no HTML/Markdown injection); `dangerouslySetInnerHTML` is prohibited ([Frontend Architecture](../architecture/frontend-architecture.md)).
- **Secret/Error Hygiene (Implemented):** Structured logging redacts sensitive keys while allowing numeric token usage metrics; API error envelopes omit stack traces, internal paths, and credentials.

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
