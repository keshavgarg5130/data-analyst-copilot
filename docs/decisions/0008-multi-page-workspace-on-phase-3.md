# 0008: Multi-Page Workspace on Top of the Phase 3 Copilot

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** Project owner

## Context

Two implementations of the same scope were developed in parallel: the `phase3` branch (persistent sessions, Gemini tool-calling Copilot, SQLGlot SQL guardrails, dataset analytics helpers, single-page workspace UI) and a multi-dataset workspace branch (six-page UI, multi-file upload, workspace dataset selection, Charts & Analytics page, Data Quality page, Settings). They were merged with **phase 3 code taking priority** wherever both implemented the same thing, while every capability of the workspace brief had to keep working.

## Decision

- **Backend:** phase 3 backend unchanged in design. The only additions are `GET /api/v1/system` (non-secret configuration for Settings) and a `CAST(... AS DATE)` on date-grain buckets so results are identical across DuckDB versions. The workspace branch's duplicate backend modules (its own sessions, SQL sandbox, chart and quality services) were removed.
- **Routing:** `react-router-dom` with six routes (`/`, `/copilot`, `/datasets`, `/charts`, `/quality`, `/settings`) inside `AppShell`; the phase 3 single-page `WorkspacePage`/`DatasetSection` were superseded by these pages.
- **Copilot:** the `/copilot` page renders the phase 3 `AnalysisWorkspace` (sessions, tool activity, SQL runner) unchanged except for an optional `defaultDatasetIds` prop: new sessions start with the workspace's selected datasets. Conversations persist server-side in phase 3 sessions.
- **Workspace state:** `WorkspaceProvider` (React context) holds the dataset list, selected/active datasets and pinned charts, persisted in `localStorage` (`dac.selection`, `dac.pinnedCharts`). The selection cap (10) matches the phase 3 session `dataset_ids` limit.
- **Copilot → Charts (added 2026-12-18):** a Copilot chart is pinned as a *spec*, rebuilt from the persisted `generate_chart_data` tool arguments (filters included), never as stored points; the Charts page re-computes it through the analyze endpoint. If the arguments were truncated by `MAX_TOOL_OUTPUT_CHARS`, the chart cannot be pinned. The open session can adopt the workspace selection in place (`PATCH /sessions/{id}`), keeping its history.
- **Charts & Quality:** computed by the phase 3 `POST /datasets/{id}/analyze` endpoint (`chart`, `anomalies`) and the stored dataset profile. Chart *suggestions* are planned client-side from the profile's `semantic_type`s (`features/charts/suggestions.ts`); quality findings are derived only from measured profile and IQR results (`features/quality/buildQuality.ts`).

## Alternatives Considered

- **Keep the workspace branch backend:** rejected — phase 3 has priority and already covers sessions, SQL safety and analytics.
- **Server-side chart suggestion / quality endpoints:** not needed; the phase 3 analyze endpoint computes every value, and planning from the profile needs no extra API.
- **Sync the workspace selection to a server session:** rejected — phase 3 sessions own their own dataset context; the workspace selection only seeds new sessions.

## Consequences

### Positive
- One backend implementation; phase 3 behavior and tests preserved (134 phase 3 backend tests pass, plus 2 for `/system`).
- All workspace pages work against phase 3 contracts.

### Negative / Trade-offs
- Workspace selection and pinned charts are per-browser (not shared across devices).
- Charts inherit phase 3 limits: at most 50 points/groups per chart; no ratio aggregation.
- Copilot SQL stays bound to one dataset per query (ADR-0007); cross-dataset questions use `compare_datasets`.

## Future Reconsideration Conditions

- Multi-user or multi-device use (move selection/pins server-side).
- Requirements for cross-dataset SQL joins in the Copilot (revisit ADR-0007).
