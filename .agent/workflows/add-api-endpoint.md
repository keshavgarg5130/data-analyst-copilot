# Workflow: Add API Endpoint

Use this workflow whenever adding or modifying a backend HTTP endpoint.

## 1. Contract Design
- Review [AGENTS.md](../../AGENTS.md#9-api-design-principles), [backend/AGENTS.md](../../backend/AGENTS.md), and [docs/api/README.md](../../docs/api/README.md).
- Confirm versioned path naming (`/api/v1/<plural-kebab-resource>`), HTTP verb, status codes, pagination/row bounds, and error codes.

## 2. Backend Implementation
- **Schemas (`backend/app/schemas/`):** Define explicit Pydantic v2 request and response DTOs (never expose ORM models directly).
- **Service & Repository (`backend/app/services/`, `backend/app/repositories/`):** Implement business logic, transaction boundaries, and DuckDB/SQLite operations in services/repositories—keep the FastAPI router thin.
- **Exceptions:** Map domain errors cleanly to the standard JSON error envelope (`error.code`, `error.message`, `error.details`, `request_id`).
- **Router (`backend/app/api/`):** Wire dependencies (`Depends(...)`), response model, status code, and OpenAPI summary/tags.

## 3. Frontend Contract Alignment (If Consumed by UI)
- Update TypeScript DTOs and typed API wrapper functions in `frontend/src/api/`.
- Ensure callers handle `ApiClientError`, loading states, and cancellation where appropriate.

## 4. Tests
- Add `pytest` integration tests covering `2xx` success, `422` validation errors, `404`/`409`/domain error envelopes, and boundary limits.
- Mock Gemini API calls if the endpoint triggers AI workflows.
- Add/update `vitest` tests if frontend API wrappers or UI components changed.

## 5. Documentation
- Update [docs/api/README.md](../../docs/api/README.md) (and endpoint contract docs) with the exact path, request/response schemas, status codes, and error codes.
- Update [docs/project/feature-status.md](../../docs/project/feature-status.md) if the endpoint completes or advances a tracked feature.
