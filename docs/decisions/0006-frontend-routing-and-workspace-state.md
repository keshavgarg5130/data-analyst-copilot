# 0006: Frontend Routing and Session-Held Multi-Dataset Workspace State

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Project Owner

## Context

The UI moved from a single workspace screen to six pages (Overview, AI Copilot, Datasets, Charts & Analytics, Data Quality, Settings). Users select **several** datasets at once and mark one as active; that selection must survive navigation and page refreshes, and must be the actual context (and authorization boundary) for AI questions, not only a visual state.

## Decision

1. **Routing:** adopt `react-router-dom` v6 (`BrowserRouter`, nested routes under a shared `AppShell` layout, `NavLink` for active state). nginx already falls back to `index.html`, so deep links and refreshes work.
2. **Client state:** a single React context (`WorkspaceProvider`) holds the dataset list, the selection (`selectedIds`, `activeId`), pinned chart specs and the chat transcript. No global state library is added.
3. **Server-held selection:** the selection is persisted on the backend in `analysis_sessions` + `session_datasets` (`PUT /api/v1/sessions/{id}/datasets`). The browser stores only the session ID (`localStorage`). `POST /sessions/{id}/queries` resolves its context exclusively from the session's selection and rejects any dataset outside it with `403 DATASET_NOT_IN_SESSION`.
4. **Pinned charts and conversation** are stored per session in `localStorage` as **specs/messages only**; chart data is always recomputed by the backend from stored datasets.

## Alternatives Considered

- **Hand-written History API router:** no dependency, but re-implements nested layouts, active links and scroll/navigation edge cases.
- **Zustand / Redux / TanStack Query:** unnecessary for the current amount of cross-page state.
- **Selection only in the browser (sent with each query):** the backend could not enforce a session-level authorization boundary, and the selection would not be restorable server-side.

## Consequences

### Positive
- Real URLs per page; selection survives navigation and refresh.
- One authorization point for multi-dataset AI context.

### Negative / Trade-offs
- Adds one runtime dependency (`react-router-dom`).
- No authentication exists, so “authorization” means “selected in this session”; anyone holding a session ID can use it (acceptable for the local single-user deployment model).
- Pinned charts and chat history live in the browser and are lost if storage is cleared; server-side message history is still planned (FR-04).

## Future Reconsideration Conditions

- Multi-user deployment (needs authentication and per-user ownership of datasets and sessions).
- Server-side persistence of messages and saved charts.
