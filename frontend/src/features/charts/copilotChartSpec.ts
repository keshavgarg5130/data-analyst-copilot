/**
 * Recover the chart spec behind a Copilot answer so it can be pinned to Charts & Analytics.
 * The pinned chart is re-computed by the backend from the dataset (never stored as points),
 * so only specs built from the persisted `generate_chart_data` tool arguments are accepted.
 */
import type { ChatMessage, JsonValue } from '../../api/types';
import type { Aggregation, ChartFilter, ChartSpec, ChartType, DateGrain } from '../../api/workspaceTypes';

const CHART_TYPES: readonly ChartType[] = ['bar', 'line', 'pie', 'scatter', 'histogram'];
const AGGREGATIONS: readonly Aggregation[] = ['count', 'sum', 'avg', 'min', 'max', 'median'];
const DATE_GRAINS: readonly DateGrain[] = ['day', 'week', 'month', 'quarter', 'year'];
const SORTS = ['asc', 'desc', 'none'] as const;
const OPERATORS: readonly ChartFilter['operator'][] = [
  '=', '!=', '>', '>=', '<', '<=', 'contains', 'not_contains', 'is_null', 'is_not_null',
];

function oneOf<T extends string>(allowed: readonly T[], value: JsonValue | undefined): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

function toFilters(value: JsonValue | undefined): ChartFilter[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const filters: ChartFilter[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
    const operator = oneOf(OPERATORS, item.operator);
    const raw = item.value;
    if (typeof item.column !== 'string' || !operator) return null;
    if (raw !== undefined && raw !== null && typeof raw === 'object') return null;
    filters.push({ column: item.column, operator, value: raw ?? null });
  }
  return filters;
}

export interface CopilotChartSpec {
  datasetId: string;
  spec: ChartSpec;
}

/** The spec of the chart shown with `message`, or null when it cannot be reproduced exactly. */
export function chartSpecFromMessage(message: ChatMessage): CopilotChartSpec | null {
  const chart = message.chart_data;
  if (!chart || !chart.dataset_id || !chart.title) return null;
  const calls = (message.tool_calls ?? []).filter((c) => c.name === 'generate_chart_data');
  // The orchestrator keeps the last successful chart; match it by title and type.
  for (const call of [...calls].reverse()) {
    const args = call.arguments;
    if (!args || args._truncated === true) continue;
    const chartType = oneOf(CHART_TYPES, args.chart_type ?? 'bar');
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!chartType || chartType !== chart.chart_type || title !== chart.title.trim()) continue;
    if (typeof args.x_column !== 'string') continue;
    const filters = toFilters(args.filters);
    if (filters === null) continue;

    const spec: ChartSpec = { chart_type: chartType, title, x_column: args.x_column };
    if (typeof args.y_column === 'string') spec.y_column = args.y_column;
    const aggregation = oneOf(AGGREGATIONS, args.aggregation);
    if (aggregation) spec.aggregation = aggregation;
    const grain = oneOf(DATE_GRAINS, args.date_grain);
    if (grain) spec.date_grain = grain;
    const sort = oneOf(SORTS, args.sort);
    if (sort) spec.sort = sort;
    if (typeof args.limit === 'number') spec.limit = args.limit;
    if (typeof args.bins === 'number') spec.bins = args.bins;
    if (filters.length > 0) spec.filters = filters;
    return { datasetId: chart.dataset_id, spec };
  }
  return null;
}
