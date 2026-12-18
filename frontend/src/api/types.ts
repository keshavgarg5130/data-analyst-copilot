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

export type DatasetJsonScalar = string | number | boolean | null;

export interface DatasetColumn {
  name: string;
  dtype: string;
  semantic_type: string;
}

export interface NumericStats {
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
  std: number | null;
}

export interface TopValue {
  value: DatasetJsonScalar;
  count: number;
}

export interface CategoricalStats {
  unique_count: number;
  top_values: TopValue[];
}

export interface ColumnProfile {
  name: string;
  dtype: string;
  semantic_type: string;
  missing_count: number;
  missing_percentage: number;
  unique_count: number;
  date_like: boolean;
  numeric_stats: NumericStats | null;
  categorical_stats: CategoricalStats | null;
}

export interface DatasetProfile {
  row_count: number;
  column_count: number;
  duplicate_row_count: number;
  columns: ColumnProfile[];
}

export interface DatasetSummary {
  id: string;
  filename: string;
  file_size: number;
  row_count: number;
  column_count: number;
  created_at: string;
  updated_at: string;
}

export interface DatasetDetail extends DatasetSummary {
  columns: DatasetColumn[];
  profile: DatasetProfile;
}

export interface DatasetListResponse {
  items: DatasetSummary[];
  total: number;
  limit: number;
  offset: number;
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type TableRow = Record<string, JsonValue>;

export interface ChartPoint {
  x: JsonValue;
  y: JsonValue;
  [key: string]: JsonValue;
}

export interface ChartSeries {
  name: string;
  data: ChartPoint[];
}

export interface ChartData {
  dataset_id: string | null;
  chart_type: string;
  title: string | null;
  x_label: string | null;
  y_label: string | null;
  series: ChartSeries[];
  data: ChartPoint[];
  truncated: boolean;
}

export interface TableData {
  dataset_id?: string | null;
  columns: string[];
  rows: TableRow[];
  row_count: number;
  truncated: boolean;
}

export interface ChatToolCall {
  id: string;
  name: string;
  arguments?: Record<string, JsonValue> | null;
}

export interface ChatToolResult {
  name: string;
  status: 'success' | 'error';
  summary: string;
  error_code?: string | null;
  error_message?: string | null;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ChatToolCall[] | null;
  tool_results?: ChatToolResult[] | null;
  chart_data?: ChartData | null;
  table_data?: TableData | null;
  assumptions?: string[] | null;
  limitations?: string[] | null;
  created_at: string;
}

export interface SessionSummary {
  id: string;
  title: string;
  dataset_ids: string[];
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface SessionDetail {
  id: string;
  title: string;
  dataset_ids: string[];
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
}

export interface SessionListResponse {
  items: SessionSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface SessionCreateInput {
  title?: string;
  dataset_ids?: string[];
}

export interface SessionUpdateInput {
  title?: string;
  dataset_ids?: string[];
}

export interface MessageCreateInput {
  content: string;
  dataset_ids?: string[];
}

export interface MessageExchangeResponse {
  session: SessionDetail;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export interface SessionSqlInput {
  sql: string;
  dataset_id?: string;
}

export interface SessionSqlExecution {
  session_id: string;
  dataset_id: string;
  sql: string;
  columns: string[];
  rows: TableRow[];
  row_count: number;
  truncated: boolean;
  duration_ms: number;
  assumptions: string[];
}
