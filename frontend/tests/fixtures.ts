import { vi } from 'vitest';

import * as datasetsApi from '../src/api/datasets';
import * as healthApi from '../src/api/health';
import * as sessionsApi from '../src/api/sessions';
import * as systemApi from '../src/api/system';
import type { AnalysisSession, ChartResponse, DatasetSummary, QueryResponse, SessionMessage, SystemInfo } from '../src/api/types';

export function makeDataset(id: string, name: string, rows = 100, cols = 5): DatasetSummary {
  return {
    id,
    name,
    original_filename: `${name}.csv`,
    file_format: 'csv',
    file_size_bytes: 2048,
    row_count: rows,
    column_count: cols,
    created_at: `2026-12-1${id.length % 9}T10:00:00Z`,
    updated_at: '2026-12-18T10:00:00Z',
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
};

export function makeChart(type: ChartResponse['chart_type'], overrides: Partial<ChartResponse> = {}): ChartResponse {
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
    chart_type: type,
    title: `${type} chart`,
    dataset_id: 'd1',
    dataset_name: 'sales',
    x_field: 'category',
    y_field: 'revenue',
    x_label: 'Category',
    y_label: 'Total Revenue',
    data,
    truncated: false,
    spec: { chart_type: type, x_field: 'category', y_field: 'revenue', aggregation: 'sum' },
    ...overrides,
  };
}

export function makeQueryResponse(overrides: Partial<QueryResponse> = {}): QueryResponse {
  return {
    message_id: 'm1',
    answer: 'ok',
    model: 'gemini-test',
    dataset_ids: [],
    active_dataset_id: null,
    steps: 1,
    sql: null,
    columns: null,
    rows: null,
    row_count: null,
    truncated: false,
    chart: null,
    chart_spec: null,
    ...overrides,
  };
}

/** Stub every API used by the workspace shell; returns spies for assertions. */
export function mockWorkspaceApis(options: {
  datasets?: DatasetSummary[];
  session?: Partial<AnalysisSession>;
  messages?: SessionMessage[];
} = {}) {
  const datasets = options.datasets ?? [];
  const session: AnalysisSession = {
    id: 's1',
    title: 'Analysis workspace',
    dataset_ids: [],
    active_dataset_id: null,
    created_at: '2026-12-18T10:00:00Z',
    updated_at: '2026-12-18T10:00:00Z',
    ...options.session,
  };
  window.localStorage.setItem('dac.sessionId', JSON.stringify(session.id));
  return {
    health: vi.spyOn(healthApi, 'fetchBackendHealth').mockResolvedValue({
      status: 'ok',
      service: 'api',
      version: '0.1.0',
      environment: 'test',
      database: 'ok',
    }),
    system: vi.spyOn(systemApi, 'getSystemInfo').mockResolvedValue(SYSTEM_INFO),
    listDatasets: vi.spyOn(datasetsApi, 'listAllDatasets').mockResolvedValue(datasets),
    getSession: vi.spyOn(sessionsApi, 'getSession').mockResolvedValue(session),
    createSession: vi.spyOn(sessionsApi, 'createSession').mockResolvedValue(session),
    listSessions: vi
      .spyOn(sessionsApi, 'listSessions')
      .mockResolvedValue({ items: [session], total: 1, limit: 10, offset: 0 }),
    updateSelection: vi
      .spyOn(sessionsApi, 'updateSessionDatasets')
      .mockImplementation(async (_id, payload) => ({ ...session, ...payload })),
    listMessages: vi.spyOn(sessionsApi, 'listMessages').mockResolvedValue(options.messages ?? []),
    clearMessages: vi.spyOn(sessionsApi, 'clearMessages').mockResolvedValue(undefined),
    suggestions: vi
      .spyOn(datasetsApi, 'getChartSuggestions')
      .mockImplementation(async (id) => ({ dataset_id: id, dataset_name: id, charts: [] })),
  };
}
