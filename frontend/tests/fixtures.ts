import { vi } from 'vitest';

import { datasetsApi } from '../src/api/datasets';
import * as healthApi from '../src/api/health';
import { sessionsApi } from '../src/api/sessions';
import * as systemApi from '../src/api/system';
import type {
  ChartData,
  ColumnProfile,
  DatasetDetail,
  DatasetSummary,
  SessionDetail,
  SessionSummary,
} from '../src/api/types';
import * as workspaceApi from '../src/api/workspace';
import type { SystemInfo } from '../src/api/workspaceTypes';

export const NOW = '2026-12-18T10:00:00Z';

export function makeDataset(id: string, filename: string, rows = 100, cols = 5): DatasetSummary {
  return {
    id,
    filename,
    file_size: 2048,
    row_count: rows,
    column_count: cols,
    created_at: `2026-12-1${id.length % 9}T10:00:00Z`,
    updated_at: NOW,
  };
}

export function makeColumn(
  name: string,
  semantic_type: 'numeric' | 'categorical' | 'datetime' | 'boolean',
  overrides: Partial<ColumnProfile> = {},
): ColumnProfile {
  return {
    name,
    dtype: semantic_type === 'numeric' ? 'float64' : semantic_type === 'datetime' ? 'datetime64' : 'object',
    semantic_type,
    missing_count: 0,
    missing_percentage: 0,
    unique_count: 3,
    date_like: semantic_type === 'datetime',
    numeric_stats: semantic_type === 'numeric' ? { min: 1, max: 100, mean: 50, median: 50, std: 10 } : null,
    categorical_stats: semantic_type === 'categorical' ? { unique_count: 3, top_values: [{ value: 'Books', count: 40 }] } : null,
    ...overrides,
  };
}

/** Sales-like dataset: date, category, channel, revenue, marketing_spend. */
export function makeDetail(id: string, filename: string, columns?: ColumnProfile[], duplicateRows = 0): DatasetDetail {
  const cols = columns ?? [
    makeColumn('order_id', 'numeric', { unique_count: 100 }),
    makeColumn('order_date', 'datetime'),
    makeColumn('category', 'categorical'),
    makeColumn('channel', 'categorical', { unique_count: 2 }),
    makeColumn('revenue', 'numeric', { unique_count: 90 }),
    makeColumn('marketing_spend', 'numeric', { unique_count: 80 }),
  ];
  return {
    ...makeDataset(id, filename, 100, cols.length),
    columns: cols.map((c) => ({ name: c.name, dtype: c.dtype, semantic_type: c.semantic_type })),
    profile: { row_count: 100, column_count: cols.length, duplicate_row_count: duplicateRows, columns: cols },
  };
}

export const SYSTEM_INFO: SystemInfo = {
  app_name: 'Data Analyst Copilot API',
  version: '0.1.0',
  environment: 'test',
  llm_provider: 'gemini',
  llm_model: 'gemini-2.5-flash',
  ai_enabled: false,
  max_upload_mb: 50,
  max_query_rows: 1000,
  max_dataset_rows: 200000,
  max_dataset_columns: 200,
};

export function makeChart(type: string, overrides: Partial<ChartData> = {}): ChartData {
  const data =
    type === 'scatter'
      ? [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ]
      : [
          { x: 'Books', y: 120 },
          { x: 'Games', y: 80 },
        ];
  return {
    dataset_id: 'd1',
    chart_type: type,
    title: `${type} chart`,
    x_label: 'category',
    y_label: 'sum of revenue',
    series: [{ name: 'sum of revenue', data }],
    data,
    truncated: false,
    ...overrides,
  };
}

export function makeSessionDetail(overrides: Partial<SessionDetail> = {}): SessionDetail {
  return { id: 's1', title: 'Analysis', dataset_ids: [], messages: [], created_at: NOW, updated_at: NOW, ...overrides };
}

/** Stub every API used by the workspace shell and pages; returns spies for assertions. */
export function mockWorkspaceApis(options: { datasets?: DatasetSummary[]; sessions?: SessionSummary[]; system?: Partial<SystemInfo> } = {}) {
  const datasets = options.datasets ?? [];
  const sessions = options.sessions ?? [];
  return {
    health: vi.spyOn(healthApi, 'fetchBackendHealth').mockResolvedValue({
      status: 'ok',
      service: 'api',
      version: '0.1.0',
      environment: 'test',
      database: 'ok',
    }),
    system: vi.spyOn(systemApi, 'getSystemInfo').mockResolvedValue({ ...SYSTEM_INFO, ...options.system }),
    listAllDatasets: vi.spyOn(workspaceApi, 'listAllDatasets').mockResolvedValue(datasets),
    // Used by the phase 3 Copilot components.
    listDatasets: vi
      .spyOn(datasetsApi, 'list')
      .mockResolvedValue({ items: datasets, total: datasets.length, limit: 20, offset: 0 }),
    listSessions: vi
      .spyOn(sessionsApi, 'list')
      .mockResolvedValue({ items: sessions, total: sessions.length, limit: 50, offset: 0 }),
    createSession: vi
      .spyOn(sessionsApi, 'create')
      .mockImplementation(async (input) => makeSessionDetail({ title: input.title ?? 'Analysis', dataset_ids: input.dataset_ids ?? [] })),
    generateChart: vi.spyOn(workspaceApi, 'generateChart').mockImplementation(async (id, spec) =>
      makeChart(spec.chart_type, { dataset_id: id, title: spec.title }),
    ),
    fetchDataset: vi
      .spyOn(datasetsApi, 'get')
      .mockImplementation(async (id) => makeDetail(id, datasets.find((d) => d.id === id)?.filename ?? id)),
  };
}

/** Seed the browser-persisted workspace selection (key `dac.selection`). */
export function seedSelection(selectedIds: string[], activeId: string | null = selectedIds[0] ?? null): void {
  window.localStorage.setItem('dac.selection', JSON.stringify({ selectedIds, activeId }));
}

export function storedSelection(): { selectedIds: string[]; activeId: string | null } | null {
  const raw = window.localStorage.getItem('dac.selection');
  return raw ? (JSON.parse(raw) as { selectedIds: string[]; activeId: string | null }) : null;
}
