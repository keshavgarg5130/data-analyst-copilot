# frontend/AGENTS.md — Frontend Scoped Instructions

> **Scope:** Applies to all files under `frontend/`. Extends—and never overrides—the root [AGENTS.md](../AGENTS.md).
> **Current State:** Six-page routed workspace implemented (`react-router-dom`, `WorkspaceProvider` context, multi-file upload, multi-dataset selection, charts, data quality). The Copilot renders answers with SQL, result tables and pinnable charts, and loads history from the server. See [ADR-0006](../docs/decisions/0006-frontend-routing-and-workspace-state.md).

---

## 1. React Component Architecture

Organize `frontend/src/` by feature and shared primitives:

```text
frontend/
├── AGENTS.md
├── package.json            # Scripts, React, Vite, TypeScript, Tailwind CSS, Recharts, Vitest
├── tsconfig.json           # Strict TypeScript configuration
├── vite.config.ts          # Vite, Tailwind plugin & Vitest config
├── Dockerfile
├── nginx.conf
├── src/
│   ├── main.tsx            # Application entrypoint
│   ├── index.css           # Tailwind CSS entrypoint
│   ├── App.tsx             # Top-level app shell
│   ├── api/                # Typed HTTP client, DTO types, endpoint wrappers
│   ├── pages/              # Top-level route/workspace pages
│   ├── components/         # Reusable UI primitives (ui/) and charts/
│   ├── features/           # Domain modules (layout, datasets, copilot-chat, etc.)
│   ├── hooks/              # Shared custom hooks
│   ├── types/              # (planned) Shared domain TypeScript types
│   └── utils/              # (planned) Pure formatting & validation helpers
└── tests/                  # Shared test setup & integration specs
```

- Keep presentational components pure and small; move side effects, data fetching, and complex state transitions into custom hooks or feature containers.
- Co-locate feature-specific components, hooks, and tests inside `src/features/<feature>/` as features grow.

---

## 2. TypeScript Conventions

- Enable `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"noImplicitReturns": true` in `tsconfig.json`.
- **No `any`:** Use `unknown` with runtime narrowing/type guards for untrusted payloads, or explicit generics/discriminated unions.
- Define API request/response types in `src/api/types.ts` (or per-resource modules) matching the backend Pydantic contracts in [docs/api/README.md](../docs/api/README.md).
- Use discriminated unions for async UI states (e.g., `idle | loading | success | error`) and analysis result variants (table, summary metric, chart, error).

---

## 3. API Integration

- Centralize all HTTP communication in `src/api/client.ts` using `import.meta.env.VITE_API_BASE_URL` (never hardcode `localhost` URLs inside components).
- Never call `fetch` directly inside React components; invoke typed API functions (e.g., `datasetsApi.upload(file)`, `queriesApi.run(sessionId, payload)`).
- Normalize backend error envelopes (`error.code`, `error.message`, `request_id`) into a typed `ApiClientError` class so components handle errors uniformly.
- Support request cancellation (`AbortSignal`) for long-running analytical queries or navigation transitions.
- Never place `GEMINI_API_KEY` or any secret in `VITE_*` variables—all AI calls proxy through the FastAPI backend.

---

## 4. State Management

- **Server State:** Manage asynchronous backend data (datasets, profiles, session history, query results) via dedicated hooks or a lightweight server-state library (e.g., TanStack Query if adopted via ADR), keeping cache invalidation explicit after mutations (uploads, deletes, new queries).
- **Local UI State:** Keep transient UI state (modal open/closed, active tab, draft prompt text, selected columns) local to the nearest common component with `useState` / `useReducer`.
- **URL State:** Reflect active dataset/session identifiers in routes or search params where shareable navigation matters.
- Avoid global state stores unless cross-feature client state genuinely cannot be derived from server state or URL state.

---

## 5. Component Conventions

- One primary exported component per file, named in `PascalCase` matching its filename (`QueryResultTable.tsx`).
- Props interfaces must be explicitly typed (`interface QueryResultTableProps { ... }`).
- Ensure accessibility by default: semantic HTML (`<button>`, `<table>`, `<label>`), keyboard navigation, `aria-live` regions for async status updates, and clear focus states.
- Sanitize or render AI-generated text safely as plain text/safe Markdown—never use `dangerouslySetInnerHTML` on LLM output or dataset cell values.

---

## 6. Error and Loading States

Every data-driven component or view **must** explicitly handle four UI states:

1. **Loading:** Show skeleton/spinner indicators and disable duplicate form submissions while uploads or Gemini/DuckDB queries are in flight.
2. **Empty:** Provide clear guidance and next actions when no datasets exist or a query returns zero rows.
3. **Error:** Display user-friendly messages derived from `ApiClientError`, preserve user input on failure, and offer a retry action when appropriate. Never fail silently to `console.error` alone.
4. **Partial / Truncated Results:** Clearly indicate when DuckDB/API row limits truncate a preview table (e.g., showing total rows vs. displayed rows).

---

## 7. Vitest Standards

- Use **Vitest** + **React Testing Library** (`@testing-library/react`, `@testing-library/user-event`) in `jsdom` (or `happy-dom`).
- Test behavior from the user's perspective (accessible roles, labels, visible text, disabled states), not internal component implementation details.
- Mock `src/api/` modules cleanly (or use MSW) so tests are deterministic and never require a live backend server.
- Required coverage for new UI features:
  - Happy-path interaction and rendered output.
  - Loading indicator state during pending requests.
  - Error banner/recovery rendering when the API returns a structured error.
  - Empty-state rendering when lists or tables are empty.
- Place unit tests alongside components (`ComponentName.test.tsx`) or in `frontend/tests/` for cross-feature integration flows.
