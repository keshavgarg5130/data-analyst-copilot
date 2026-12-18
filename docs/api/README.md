# API Documentation

> **Status:** Phase 1, Phase 2, and Phase 3 endpoints are implemented and verified offline (health/readiness, CSV dataset management, dataset analytics helpers, session CRUD/history, Copilot messages, and direct session SQL). Live Gemini execution is unverified without `GEMINI_API_KEY`. Update this document whenever any endpoint is added, modified, or removed.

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

- [API Contracts](api-contracts.md) — Implemented endpoint details, request/response schemas, examples, and error codes

## Endpoint Groups

Endpoint details will be documented here as each module is implemented via [.agent/workflows/add-api-endpoint.md](../../.agent/workflows/add-api-endpoint.md):

| Resource Group | Implemented Prefix | Status |
| :--- | :--- | :--- |
| Health & Readiness | `/api/v1/health`, `/health`, `/ready` | Implemented & Verified (Phase 1) |
| Datasets (upload, list, detail, delete) | `/api/v1/datasets` | Implemented & Verified (Phase 2, CSV-only) |
| Dataset Analytics Helpers | `/api/v1/datasets/{dataset_id}/(schema|profile|sample|analyze)` | Implemented & Verified (Phase 3; `sample` added 2026-12-18) |
| Analysis Sessions & History | `/api/v1/sessions` | Implemented & Verified offline (Phase 3) |
| Copilot Messages & Direct SQL | `/api/v1/sessions/{session_id}/(messages|sql)` | Implemented & Verified offline (Phase 3); live Gemini single-dataset turn verified 2026-12-18 |
| System (non-secret config) | `/api/v1/system` | Implemented & Verified |
