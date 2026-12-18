/** Types for the multi-page workspace, mirroring phase 3 backend analytics contracts. */
import type { ChartData } from './types';

export type ChartType = 'bar' | 'line' | 'pie' | 'scatter' | 'histogram';
export type Aggregation = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'median';
export type DateGrain = 'day' | 'week' | 'month' | 'quarter' | 'year';

/** Mirrors backend `FilterCondition`: a predicate the backend binds as a parameter. */
export interface ChartFilter {
  column: string;
  operator: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains' | 'not_contains' | 'is_null' | 'is_not_null';
  value?: string | number | boolean | null;
}

/** Mirrors backend `GenerateChartDataRequest` (POST /datasets/{id}/analyze, type "chart"). */
export interface ChartSpec {
  chart_type: ChartType;
  title: string;
  x_column: string;
  y_column?: string | null;
  aggregation?: Aggregation | null;
  date_grain?: DateGrain | null;
  limit?: number;
  bins?: number;
  sort?: 'asc' | 'desc' | 'none';
  /** Set on specs taken from Copilot tool calls; the chart builder does not create filters. */
  filters?: ChartFilter[];
}

/** Chart computed by the backend plus the spec that produced it (needed for pinning). */
export interface ComputedChart {
  datasetId: string;
  datasetName: string;
  spec: ChartSpec;
  data: ChartData;
  rationale?: string;
}

export interface AnomalyFinding {
  method: 'iqr' | 'zscore' | 'missing' | 'category_frequency';
  column: string;
  severity: string;
  summary: string;
  details: Record<string, unknown>;
}

export interface AnomalyReport {
  dataset_id: string;
  findings: AnomalyFinding[];
  finding_count: number;
  assumptions?: string[];
  limitations?: string[];
}

export interface AnalyzeResponse<T> {
  dataset_id: string;
  analysis_type: string;
  result: T;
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
  max_dataset_rows: number;
  max_dataset_columns: number;
}
