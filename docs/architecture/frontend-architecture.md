# Frontend Architecture

> **Status:** Phases 1–3 implemented (`React + Vite + TypeScript + Tailwind CSS + Recharts + Vitest`) including health status, CSV dataset workspace, sessions/Copilot chat, persisted artifacts, chart rendering, result tables, and direct SQL runner. Live Gemini calls and Docker runtime remain unverified. Follows [frontend/AGENTS.md](../../frontend/AGENTS.md).

---

## 1. Feature-Based Directory Layout (Actual Phases 1–3)

```text
frontend/
├── AGENTS.md
├── package.json                 # React 18, Vite 6, TypeScript 5, Tailwind CSS 4, Recharts 2, Vitest 3
├── tsconfig.json                # strict: true, noUncheckedIndexedAccess: true
├── vite.config.ts               # Vite + Tailwind plugin + Vitest jsdom config
├── Dockerfile                   # Multi-stage Node 22 build + Nginx static server
├── src/
│   ├── main.tsx                 # React root mount inside BrowserRouter (v7 future flags)
│   ├── index.css                # Tailwind CSS v4 entrypoint
│   ├── App.tsx                  # WorkspaceProvider + routes inside AppShell (ADR-0008)
│   ├── api/
│   │   ├── client.ts            # Fetch wrapper, VITE_API_BASE_URL, ApiClientError
│   │   ├── types.ts             # Shared TypeScript DTOs incl. dataset, session, chat, chart/table, SQL types
│   │   ├── health.ts            # /api/v1/health endpoint wrapper
│   │   ├── datasets.ts          # /api/v1/datasets endpoint wrappers
│   │   ├── sessions.ts          # /api/v1/sessions CRUD, /messages, /sql wrappers
│   │   ├── system.ts            # /api/v1/system (non-secret config)
│   │   ├── workspace.ts         # listAllDatasets, upload with progress (XHR), analyze chart/anomalies
│   │   └── workspaceTypes.ts    # ChartSpec, AnomalyReport, SystemInfo
│   ├── pages/
│   │   └── OverviewPage, CopilotPage, DatasetsPage, ChartsPage, QualityPage, SettingsPage, NotFoundPage
│   ├── features/
│   │   ├── layout/              # AppShell, Sidebar (NavLink), Header, navigation
│   │   ├── workspace/           # WorkspaceContext (datasets, selection, pinned charts), storage
│   │   ├── datasets/            # UploadPanel, useMultiUpload, DatasetTable, DatasetSelector,
│   │   │                        # DatasetProfilePanel, DatasetProfileView, useDatasets
│   │   ├── charts/              # ChartRenderer, ChartCard, ChartBuilder, suggestions (planner)
│   │   ├── quality/             # buildQuality (report from profile + IQR outliers)
│   │   └── copilot-chat/        # useCopilotSessions, AnalysisWorkspace, SessionSidebar, ChatMessageItem,
│   │                            # ToolActivity, ResultTable, SqlRunner + tests
│   ├── utils/
│   │   ├── format.ts            # Number/percentage/bytes/date formatting helpers
│   │   ├── dataset.ts           # datasetRelationName, shortIdentifier
│   │   └── errors.ts            # toErrorShape helper
│   ├── components/
│   │   ├── ui/                  # Panel, StatusBadge, EmptyState, ErrorBanner, Button, Modal, PageHeader, StatCard, Skeleton
│   │   └── charts/              # ChartCard powered by Recharts (bar/line/pie/scatter/histogram)
│   └── hooks/
│       ├── useBackendHealth.ts  # Health polling/refresh hook with AbortController
│       ├── useAsync.ts          # Abortable loader hook
│       └── useSystemInfo.ts     # /api/v1/system
└── tests/
    ├── setup.ts                 # Vitest + jest-dom + ResizeObserver polyfill + fixed-size ResponsiveContainer
    └── *.test.tsx               # Page-level tests (navigation, selection, upload, charts, quality, copilot)
```

---

## 2. Pages, Features & Component Rules

- **Routing (`src/App.tsx`, [ADR-0008](../decisions/0008-multi-page-workspace-on-phase-3.md)):** `react-router-dom` routes inside `features/layout/AppShell` (sidebar + header): `/` Overview, `/copilot` AI Copilot (phase 3 `AnalysisWorkspace`), `/datasets` (multi-upload, selection table, profile via `DatasetProfileView` plus `DatasetSamplePreview` from `GET /datasets/{id}/sample`), `/charts` (suggestions, builder, pinned charts including charts pinned from Copilot answers via `features/charts/copilotChartSpec.ts`), `/quality`, `/settings`, plus a not-found route.
- **Pages (`src/pages/`):** Compose feature modules and define high-level layout—pages contain minimal state logic.
- **Feature Modules (`src/features/<feature>/`):** Encapsulate feature-specific components, custom hooks (e.g., `useDatasets.ts`, `useCopilotSessions.ts`), and co-located `*.test.tsx` tests.
- **Presentational Components (`src/components/` & leaf components):** Accept explicit typed props, avoid direct API calls, and handle rendering cleanly for `loading`, `empty`, `error`, and `success` states.

---

## 3. Centralized API Client & Contracts

- **Single HTTP Gateway (`src/api/client.ts`):**
  - Reads base URL from `import.meta.env.VITE_API_BASE_URL`.
  - Attaches JSON headers automatically (except for `FormData` uploads).
  - Parses backend error envelopes (`error.code`, `error.message`, `error.details`, `request_id`) into a typed `ApiClientError`.
  - Accepts `AbortSignal` on query and fetch methods so unmounting or switching sessions cancels stale requests.
- **Type Alignment:** Request/response interfaces in `src/api/types.ts` mirror Pydantic schemas in [API Contracts](../api/api-contracts.md) with zero `any` types.

---

## 4. State Management Strategy

| State Category | Mechanism | Examples |
| :--- | :--- | :--- |
| **Server State** | Feature hooks with explicit refresh/invalidation (or TanStack Query if adopted via ADR) | Dataset list, schema profile, session list, message history |
| **Workspace State** | `features/workspace/WorkspaceContext.tsx` (React context, persisted to `localStorage`) | Dataset list, selected/active datasets (cap 10), pinned chart specs |
| **Copilot Session State** | `features/copilot-chat/useCopilotSessions.ts` | Selected session, messages, SQL runs |
| **Local Ephemeral UI State** | `useState` / `useReducer` inside nearest feature component | Upload progress, prompt input draft, SQL editor toggle, active result tab |

---

## 5. UX Guardrails & Security on the Client

1. **Mandatory 4-State Handling:** Every async view explicitly implements loading indicators, empty guidance, actionable error banners with retry, and truncated-row notices (`truncated: true`).
2. **XSS Prevention:** Render LLM explanations and dataset cell values using escaped React text nodes (plain text; no Markdown/HTML renderer) without raw HTML execution (`dangerouslySetInnerHTML` is forbidden).
3. **Zero Client Secrets:** Only public `VITE_*` variables are referenced in `frontend/`; Gemini API calls never originate from the browser.

---

## Related Documents

- [Architecture Overview](overview.md) | [System Design](system-design.md) | [Data Flow](data-flow.md)
- [frontend/AGENTS.md](../../frontend/AGENTS.md) | [API Contracts](../api/api-contracts.md)
- [Testing Strategy](../engineering/testing-strategy.md)
