# Data Analyst Copilot

An AI-powered data analyst. Upload one or more CSV files, ask questions in plain English, and get grounded answers with business insights, charts, the SQL that produced them, anomaly explanations and a short "how I got this" explanation — all computed by validated, read-only queries over your data, never invented by the model.

**Stack:** React + TypeScript + Vite + Tailwind + Recharts · FastAPI + Pydantic · DuckDB + Pandas · SQLite + SQLAlchemy · Google Gemini (tool calling) · Docker

> 📸 **Screenshots & demo video:** _add links here_ (e.g. `docs/screenshots/*.png`, demo video URL).

---

## Features

| Assessment requirement | How it is implemented |
| :--- | :--- |
| Upload and validate one or more CSV files | Multi-file picker and drag-and-drop with per-file progress, retry and failure reasons. Server-side checks: extension, size (`MAX_UPLOAD_MB`), encoding, row/column limits; files stored under server-generated UUIDs. |
| Answer questions in natural language | **AI Copilot** page: Gemini plans and calls 8 typed analytical tools (schema, profile, sample rows, aggregate, compare datasets, read-only SQL, anomalies, chart data). |
| Business insights and summaries | Answers follow a fixed structure: direct answer → **Key insights** → **How I got this**, rendered as safe Markdown. |
| Charts (bar, line, pie, scatter, histogram) | Copilot charts render inline; the **Charts & Analytics** page adds suggested charts, a chart builder, pinned charts (including charts pinned from Copilot answers), enlarge and CSV export. |
| Generate SQL when appropriate | SQL is validated (SQLGlot AST allowlist, read-only DuckDB, timeout, row cap), shown in the answer, copyable, and editable/re-runnable in the built-in SQL runner. |
| Detect anomalies and explain why | `detect_anomalies` (IQR, z-score, missing values, rare categories) returns the method, threshold and observed values; the model must explain why each item was flagged. The **Data Quality** page shows the same findings per dataset. |
| Explain reasoning | Every answer includes a **How I got this** section (datasets, columns, filters, aggregations, tools) plus assumptions/limitations from the tools; the full tool trail is available under **Analysis steps**. |
| Conversation context | Persistent sessions (SQLite); the last `MAX_CONTEXT_MESSAGES` turns are sent as history, so follow-up questions work. |

**Bonus features:** multi-file analysis (sessions span up to 10 datasets; the model is told about every dataset and must name the one it queries) · dashboard (Overview + Charts & Analytics) · data quality checks · agentic tool calling with bounded steps · export reports (Markdown report of a conversation, CSV export of chart data) · observability (structured JSON logs with request IDs, model, prompt version, steps, token usage) · dataset sample-row preview.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React SPA (Vite)"]
    UI["Pages: Overview · AI Copilot · Datasets<br/>Charts & Analytics · Data Quality · Settings"]
    WS["WorkspaceContext<br/>(selected datasets, pinned charts)"]
  end

  subgraph API["FastAPI backend"]
    R["Routers /api/v1<br/>datasets · sessions · analytics · system"]
    S["Services<br/>DatasetService · SessionService · CopilotService"]
    O["CopilotOrchestrator<br/>bounded tool-calling loop"]
    T["ToolRegistry (8 read-only tools)<br/>session-scoped dataset authorization"]
    A["AnalyticsService<br/>aggregate · compare · anomalies · charts"]
    V["SQL guardrails<br/>SQLGlot validation + read-only DuckDB<br/>timeout · row cap · no external access"]
    P["LLM provider adapter<br/>GeminiProvider / FakeLLMProvider"]
  end

  G[("Google Gemini API")]
  M[("SQLite<br/>datasets · sessions · messages")]
  D[("DuckDB<br/>one table per CSV")]
  F[("Uploaded CSV files")]

  UI --> R
  WS -.-> UI
  R --> S
  S --> O
  O <--> P
  P <--> G
  O --> T --> A --> V --> D
  S --> M
  S -->|ingest + profile with Pandas| D
  S --> F
```

**Request flow for a question:** the Copilot sends the question to `POST /api/v1/sessions/{id}/messages` → `CopilotService` loads the session's authorized datasets and recent history → the orchestrator gives Gemini the dataset metadata (as untrusted data) and tool definitions → Gemini calls tools, each validated with Pydantic and executed read-only against DuckDB → results go back to Gemini until it writes the final answer → the answer plus tables, chart data, SQL, assumptions and limitations are stored and rendered.

More detail: [docs/architecture/](docs/architecture/README.md) · [API contracts](docs/api/api-contracts.md) · [AI design](docs/ai/agent-design.md) · [decision records](docs/decisions/README.md).

## Quick start

### Option A — local (Python ≥ 3.9, Node ≥ 20)

```bash
cp .env.example .env                       # then set GEMINI_API_KEY in .env
python3 -m venv backend/.venv
backend/.venv/bin/pip install -e "backend[dev]"
(cd frontend && npm install)
./scripts/dev.sh                           # API :8000, UI http://localhost:5173
```

### Option B — Docker

```bash
cp .env.example .env                       # set GEMINI_API_KEY
docker compose up --build                  # UI http://localhost:5173, API :8000
```

> Docker manifests are included for both services; local runs via `scripts/dev.sh` are the verified path.

Then open the app, go to **Datasets**, upload the files in [`sample-data/`](sample-data/README.md), select them, and ask questions on the **AI Copilot** page.

Without `GEMINI_API_KEY`, everything except Copilot answers works (upload, profiling, charts, data quality, SQL runner); the Copilot shows a clear "AI not configured" message.

## Sample data

[`sample-data/`](sample-data/README.md) contains three related synthetic files (`sales.csv`, `marketing.csv`, `customers.csv`) with planted issues (outlier orders, missing values, a duplicate row, a declining product, a spend spike) so every example question has something to find. Regenerate them with `python3 sample-data/generate.py`.

Example questions: *Which region generated the highest revenue?* · *Show monthly sales trends.* · *Which products are underperforming?* · *What are the top five customers?* · *Generate SQL for this analysis.* · *Detect anomalies in the dataset.*

## Testing

```bash
./scripts/verify.sh   # backend: pytest + ruff + mypy · frontend: vitest + tsc + production build
```

The suites run offline: the LLM is replaced by a scripted `FakeLLMProvider` / mocked SDK, so the orchestration loop, tool validation, authorization, SQL guardrails and UI states are tested deterministically.

## Assumptions & implementation notes

- **Grounded answers only:** the model never receives whole tables; it gets dataset metadata, bounded samples (at most `MAX_PREVIEW_ROWS` rows) and compacted tool outputs, and numbers in answers come from tool results. Dataset names, column names and cell values are treated as untrusted data in prompts (prompt-injection defense).
- **Read-only by construction:** SQL from the model or the user must be a single `SELECT`/`WITH` over the session's own dataset tables; DDL/DML, external file/network functions and other tables are rejected before execution.
- **One dataset per SQL query:** cross-file questions are answered by querying each dataset (or with `compare_datasets`) and combining results; arbitrary SQL joins across files are intentionally not allowed ([ADR-0007](docs/decisions/0007-phase-3-copilot-session-sql-guardrails.md)).
- **Bounded agent:** each question has a step and tool-call budget (`MAX_AGENT_STEPS`, `MAX_TOOL_CALLS`); if it runs out, the Copilot answers from the results gathered so far and says so.
- **CSV only**, up to `MAX_UPLOAD_MB` / `MAX_DATASET_ROWS` / `MAX_DATASET_COLUMNS`. Charts show at most 50 groups/points.
- **Single-user, local-first:** no authentication; workspace selection and pinned charts are stored in the browser; metadata in SQLite.
- **Not implemented:** streaming responses, forecasting, semantic search, authentication.

Known limitations are tracked in [docs/project/known-issues.md](docs/project/known-issues.md); feature status in [docs/project/feature-status.md](docs/project/feature-status.md).

## Project structure

```text
backend/        FastAPI app (api/, services/, analytics/, ai/, db/, repositories/, schemas/) + pytest suite
frontend/       React app (pages/, features/, components/, api/) + vitest suite
sample-data/    Synthetic CSVs and their generator
docs/           Architecture, API contracts, AI design, ADRs, project status
scripts/        dev.sh (run both servers), verify.sh (all checks)
```

This repository is also set up for AI coding agents: see [AGENTS.md](AGENTS.md) (canonical engineering spec) and the adapters [CLAUDE.md](CLAUDE.md), [GEMINI.md](GEMINI.md).

## Google drive link for the screen recording working of app
https://drive.google.com/file/d/1D3RR_XZHNm7dMwdsU9kNYz-L3gIKR9BV/view?usp=sharing

https://github.com/user-attachments/assets/b07884d1-dc1c-4f91-8726-b54486a59367
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 34 PM" src="https://github.com/user-attachments/assets/71b305ff-35a5-4b67-95e0-762e6d755289" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 28 PM" src="https://github.com/user-attachments/assets/cd8b2ed1-b02e-4dc8-8c13-ea2afcf340a1" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 26 PM" src="https://github.com/user-attachments/assets/97fea2aa-cc20-4113-b16b-ecf2436f2d24" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 21 PM" src="https://github.com/user-attachments/assets/323a2993-f45d-4152-ad11-a1a7c9f3031d" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 17 PM" src="https://github.com/user-attachments/assets/9a669292-cf1a-4528-bf7e-33993d65ae30" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 14 PM" src="https://github.com/user-attachments/assets/7038dd93-956d-4301-9c7c-2e084cfdb343" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 10 PM" src="https://github.com/user-attachments/assets/82f8c7bd-5ab7-462a-8353-f33e8c7ba91c" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 06 PM" src="https://github.com/user-attachments/assets/c712b5ca-2619-480b-a45b-fa067db262f0" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 43 03 PM" src="https://github.com/user-attachments/assets/18a1c115-762b-4281-9a48-4b01f7816c23" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 59 PM" src="https://github.com/user-attachments/assets/f03c5772-892b-4b7a-a87f-017df651f898" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 56 PM" src="https://github.com/user-attachments/assets/cfe3483e-bde4-4d46-bc0c-09172410f157" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 56 PM" src="https://github.com/user-attachments/assets/8209d916-f986-4f25-a8ed-82f2f5eca939" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 56 PM" src="https://github.com/user-attachments/assets/ad2b3f14-3683-43f6-9757-5158f34d07c5" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 51 PM" src="https://github.com/user-attachments/assets/d05965c1-390f-4873-abb2-ba1375a8e995" />
<img width="1512" height="901" alt="Screenshot 2026-12-18 at 2 42 42 PM" src="https://github.com/user-attachments/assets/13a3adf8-6307-44c3-871d-a8cbb9aa5b0a" />



