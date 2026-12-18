# Frontend Architecture

> **Status:** Multi-page workspace implemented (`React + Vite + TypeScript + Tailwind CSS + Recharts + react-router-dom + Vitest`): six routed pages under a shared `AppShell`, workspace-wide dataset selection synced to the backend session ([ADR-0006](../decisions/0006-frontend-routing-and-workspace-state.md)). AI answers depend on the pending Gemini adapter. Follows [frontend/AGENTS.md](../../frontend/AGENTS.md).

---

## 1. Feature-Based Directory Layout (Actual Phase 1 + Planned Extensions)

```text
frontend/
├── AGENTS.md
├── package.json                 # React 18, Vite 6, TypeScript 5, Tailwind CSS 4, Recharts 2, Vitest 3
├── tsconfig.json                # strict: true, noUncheckedIndexedAccess: true
├── vite.config.ts               # Vite + Tailwind plugin + Vitest jsdom config
├── Dockerfile                   # Multi-stage Node 22 build + Nginx static server
├── src/
│   ├── main.tsx                 # React root mount
│   ├── index.css                # Tailwind CSS v4 entrypoint
│   ├── App.tsx                  # Route table under AppShell + WorkspaceProvider
│   ├── api/
│   │   ├── client.ts            # Fetch wrapper, VITE_API_BASE_URL, ApiClientError
│   │   ├── types.ts             # Shared TypeScript DTOs & AsyncState union
│   │   ├── health.ts            # /api/v1/health
│   │   ├── datasets.ts          # upload (XHR progress), list, detail, delete, quality, charts
│   │   ├── sessions.ts          # sessions, selection sync, questions
│   │   └── system.ts            # /api/v1/system
│   ├── pages/
│   │   └── *Page.tsx            # Overview, Copilot, Datasets, Charts, Quality, Settings, NotFound
│   ├── features/
│   │   ├── workspace/           # WorkspaceContext (datasets, selection, session, pins, chat)
│   │   ├── charts/              # ChartRenderer, ChartCard, ChartBuilder
│   │   ├── datasets/            # UploadPanel, useMultiUpload, DatasetSelector, DatasetTable, DatasetProfile
│   │   └── layout/              # AppShell, Sidebar, Header, navigation
│   ├── components/
│   │   └── ui/                  # Button, Panel, PageHeader, StatCard, Modal, Skeleton, EmptyState, ErrorBanner, StatusBadge
│   ├── hooks/                   # useBackendHealth, useAsync, useSystemInfo
│   └── utils/format.ts          # number/date/bytes formatting, CSV export
└── tests/                       # setup (Recharts sizing mock), fixtures, page/feature tests
```

---

## 2. Pages, Features & Component Rules

- **Routing:** `react-router-dom` v6 — `/`, `/copilot`, `/datasets`, `/charts`, `/quality`, `/settings`, plus a not-found route, all nested in `AppShell` (sidebar `NavLink`s, header with active-dataset indicator and API status).
- **Workspace state:** `WorkspaceProvider` (`src/features/workspace/`) owns the dataset list, `selectedIds`/`activeId` (persisted via `PUT /sessions/{id}/datasets`; only the session ID lives in `localStorage`), pinned chart specs and the chat transcript (per-session `localStorage`).
- **Pages (`src/pages/`):** Compose feature modules and define high-level layout—pages contain minimal state logic.
- **Feature Modules (`src/features/<feature>/`):** Encapsulate feature-specific components, custom hooks (e.g., `useDatasets.ts`, `useCopilotQuery.ts`), and co-located `*.test.tsx` tests.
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
| **Navigation / URL State** | React Router params / search params | Active `datasetId` and `sessionId` |
| **Local Ephemeral UI State** | `useState` / `useReducer` inside nearest feature component | Upload progress, prompt input draft, SQL editor toggle, active result tab |

---

## 5. UX Guardrails & Security on the Client

1. **Mandatory 4-State Handling:** Every async view explicitly implements loading indicators, empty guidance, actionable error banners with retry, and truncated-row notices (`truncated: true`).
2. **XSS Prevention:** Render LLM explanations and dataset cell values using escaped React text nodes or a sanitized Markdown renderer without raw HTML execution (`dangerouslySetInnerHTML` is forbidden).
3. **Zero Client Secrets:** Only public `VITE_*` variables are referenced in `frontend/`; Gemini API calls never originate from the browser.

---

## Related Documents

- [Architecture Overview](overview.md) | [System Design](system-design.md) | [Data Flow](data-flow.md)
- [frontend/AGENTS.md](../../frontend/AGENTS.md) | [API Contracts](../api/api-contracts.md)
- [Testing Strategy](../engineering/testing-strategy.md)
