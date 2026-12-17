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
│   ├── main.tsx                 # React root mount
│   ├── index.css                # Tailwind CSS v4 entrypoint
│   ├── App.tsx                  # Top-level app shell rendering WorkspacePage
│   ├── api/
│   │   ├── client.ts            # Fetch wrapper, VITE_API_BASE_URL, ApiClientError
│   │   ├── types.ts             # Shared TypeScript DTOs incl. dataset, session, chat, chart/table, SQL types
│   │   ├── health.ts            # /api/v1/health endpoint wrapper
│   │   ├── datasets.ts          # /api/v1/datasets endpoint wrappers
│   │   └── sessions.ts          # /api/v1/sessions CRUD, /messages, /sql wrappers
│   ├── pages/
│   │   └── WorkspacePage.tsx    # Primary layout shell + backend health status + feature workspace
│   ├── features/
│   │   ├── layout/              # Sidebar, Header
│   │   ├── datasets/            # DatasetSection, useDatasets, DatasetProfileView + tests
│   │   └── copilot-chat/        # useCopilotSessions, AnalysisWorkspace, SessionSidebar, ChatMessageItem,
│   │                            # ToolActivity, ResultTable, SqlRunner + tests
│   ├── utils/
│   │   ├── format.ts            # Number/percentage/bytes/date formatting helpers
│   │   ├── dataset.ts           # datasetRelationName, shortIdentifier
│   │   └── errors.ts            # toErrorShape helper
│   ├── components/
│   │   ├── ui/                  # Panel, StatusBadge, EmptyState, ErrorBanner
│   │   └── charts/              # ChartCard powered by Recharts (bar/line/pie/scatter/histogram)
│   └── hooks/
│       └── useBackendHealth.ts  # Health polling/refresh hook with AbortController
└── tests/
    └── setup.ts                 # Vitest + @testing-library/jest-dom + ResizeObserver polyfill (no callbacks)
```

---

## 2. Pages, Features & Component Rules

- **Pages (`src/pages/`):** Compose feature modules, read URL params (`datasetId`, `sessionId`), and define high-level layout—pages contain minimal state logic.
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
| **Selection State** | Component props/state (no router dependency currently) | Active `datasetId` and `sessionId` |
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
