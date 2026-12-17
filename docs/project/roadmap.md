# Roadmap

This document outlines milestones beyond the initial MVP phases tracked in [implementation-plan.md](implementation-plan.md).

## Milestone 1: MVP (Phases 1–4)
- Single-user local/containerized Data Analyst Copilot.
- CSV/Parquet upload, DuckDB/Pandas profiling, Gemini NL-to-SQL with read-only guardrails, interactive results & basic charts, persistent SQLite session history.

## Milestone 2: Multi-Dataset & Richer Analytics
- Cross-dataset joins within a single session.
- Saved queries / pinned insight cards.
- Export results (CSV/JSON) and shareable Markdown analysis summaries.
- Expanded visualization presets (time series, bar, scatter, distribution).

## Milestone 3: Production & Team Readiness
- Authentication & per-user workspace isolation.
- Background async job queue for large dataset ingestion/profiling.
- Automated OpenAPI client generation or contract testing between FastAPI and TypeScript frontend.
- CI/CD pipeline with coverage gates, linting, and container security scanning.
