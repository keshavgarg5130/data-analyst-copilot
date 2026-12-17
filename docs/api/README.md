# API Documentation

> **Status:** Contract specification (pre-implementation). No endpoints are currently implemented. Update this document whenever any endpoint is added, modified, or removed.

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

- [API Contracts](api-contracts.md) — Detailed planned request/response schemas, examples, and error codes for all endpoints

## Planned Endpoint Groups

Endpoint details will be documented here as each module is implemented via [.agent/workflows/add-api-endpoint.md](../../.agent/workflows/add-api-endpoint.md):

| Resource Group | Planned / Implemented Prefix | Status |
| :--- | :--- | :--- |
| Health & Readiness | `/api/v1/health`, `/health`, `/ready` | Implemented & Verified (Phase 1) |
| Datasets (upload, list, profile, delete) | `/api/v1/datasets` | Planned (Phase 2) |
| Analysis Sessions & History | `/api/v1/sessions` | Planned (Phase 3) |
| Copilot Query & Execution | `/api/v1/sessions/{session_id}/queries` | Planned (Phase 3) |
