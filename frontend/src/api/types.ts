export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  database: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown> | null;
  };
  request_id?: string;
}

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: ApiClientErrorShape };

export interface ApiClientErrorShape {
  code: string;
  message: string;
  statusCode: number;
  requestId?: string;
}

export type ColumnKind = 'numeric' | 'temporal' | 'boolean' | 'text';
export type CellValue = string | number | boolean | null;

export interface ColumnProfile {
  name: string;
  dtype: string;
  kind: ColumnKind;
  null_count: number;
  distinct_count: number;
  min?: CellValue;
  max?: CellValue;
  mean?: number | null;
}

export interface DatasetSummary {
  id: string;
  name: string;
  original_filename: string;
  file_format: string;
  file_size_bytes: number;
  row_count: number;
  column_count: number;
  created_at: string;
  updated_at: string;
}

export interface DatasetDetail extends DatasetSummary {
  columns: ColumnProfile[];
  sample_rows: CellValue[][];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ColumnQuality {
  name: string;
  dtype: string;
  kind: string;
  null_count: number;
  null_pct: number;
  distinct_count: number;
  outlier_count: number | null;
  lower_bound: number | null;
  upper_bound: number | null;
}

export interface QualityFinding {
  kind: string;
  severity: 'info' | 'warning' | 'critical';
  column: string | null;
  count: number;
  message: string;
}

export interface DatasetQuality {
  dataset_id: string;
  dataset_name: string;
  row_count: number;
  column_count: number;
  duplicate_row_count: number;
  missing_cell_count: number;
  missing_cell_pct: number;
  columns: ColumnQuality[];
  findings: QualityFinding[];
}

export type ChartType = 'bar' | 'line' | 'pie' | 'scatter' | 'histogram';
export type Aggregation = 'sum' | 'avg' | 'count' | 'min' | 'max' | 'ratio';
export type TimeGrain = 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface ChartRequest {
  chart_type: ChartType;
  x_field: string;
  y_field?: string | null;
  denominator_field?: string | null;
  aggregation?: Aggregation;
  time_grain?: TimeGrain | null;
  bins?: number;
  limit?: number;
  title?: string | null;
}

export interface ChartPoint {
  x: string | number | null;
  y: number | null;
}

export interface ChartResponse {
  chart_type: ChartType;
  title: string;
  dataset_id: string;
  dataset_name: string;
  x_field: string;
  y_field: string | null;
  x_label: string;
  y_label: string;
  data: ChartPoint[];
  truncated: boolean;
  spec: ChartRequest;
  rationale?: string | null;
}

export interface ChartSuggestions {
  dataset_id: string;
  dataset_name: string;
  charts: ChartResponse[];
}

export interface AnalysisSession {
  id: string;
  title: string;
  dataset_ids: string[];
  active_dataset_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResultColumn {
  name: string;
  dtype: string;
}

export interface QueryResponse {
  message_id: string;
  answer: string;
  model: string;
  dataset_ids: string[];
  active_dataset_id: string | null;
  steps: number;
  sql: string | null;
  columns: ResultColumn[] | null;
  rows: CellValue[][] | null;
  row_count: number | null;
  truncated: boolean;
  chart: ChartResponse | null;
  chart_spec: Record<string, unknown> | null;
}

export interface SessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  dataset_ids: string[];
  sql: string | null;
  columns: ResultColumn[] | null;
  rows: CellValue[][] | null;
  truncated: boolean;
  chart: ChartResponse | null;
  chart_spec: Record<string, unknown> | null;
  created_at: string;
}

export interface SystemInfo {
  app_name: string;
  version: string;
  environment: string;
  llm_provider: string;
  llm_model: string;
  ai_enabled: boolean;
  max_upload_mb: number;
  max_query_rows: number;
}
