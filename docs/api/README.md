# API Documentation

> **Status:** Health, datasets, charts, data quality, sessions, Gemini-backed Copilot queries, conversation history and system info are implemented. Update this document whenever any endpoint is added, modified, or removed.

## API Conventions

- **Base Prefix:** `/api/v1` (operational probes at `/health` and `/ready`)
- **Serialization:** JSON (`application/json`), `multipart/form-data` for dataset file uploads
- **Validation:** Explicit Pydantic v2 request/response schemas on the backend; matching TypeScript DTOs in `frontend/src/api/`

## Standard Error Envelope

All `4xx` and `5xx` responses must return:

```json
{
  "error": {
    "code": "STRING_ERROR_CODE",
    "message": "Human-readable description without internal stack traces.",
    "details": {}
  },
  "request_id": "uuid-or-correlation-id"
}
```

## Contract Specification

- [API Contracts](api-contracts.md) — Request/response schemas, examples, and error codes (implemented and planned)

## Planned Endpoint Groups

Endpoint details will be documented here as each module is implemented via [.agent/workflows/add-api-endpoint.md](../../.agent/workflows/add-api-endpoint.md):

| Resource Group | Planned / Implemented Prefix | Status |
| :--- | :--- | :--- |
| Health & Readiness | `/api/v1/health`, `/health`, `/ready` | Implemented & Verified (Phase 1) |
| Datasets (upload, list, profile, delete) | `/api/v1/datasets` | Implemented & Verified (CSV only) |
| Data quality | `/api/v1/datasets/{id}/quality` | Implemented & Verified |
| Charts (compute, suggestions) | `/api/v1/datasets/{id}/charts`, `/charts/suggestions` | Implemented & Verified |
| Analysis sessions (multi-dataset selection) | `/api/v1/sessions`, `/sessions/{id}/datasets` | Implemented & Verified |
| Copilot query (Gemini agent) | `/api/v1/sessions/{session_id}/queries` | Implemented & Verified (fake-model tests); `501` without `GEMINI_API_KEY` |
| Copilot history | `/api/v1/sessions/{session_id}/messages` (`GET`, `DELETE`) | Implemented & Verified |
| Direct SQL re-run | `/api/v1/sessions/{session_id}/sql` | Planned (Phase 3) |
| System info | `/api/v1/system` | Implemented & Verified |
