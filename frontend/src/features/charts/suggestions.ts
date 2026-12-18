/**
 * Chooses useful charts from a dataset's real column profile. Every suggestion is then
 * computed by the backend from the stored data; nothing here produces chart values.
 */
import type { ColumnProfile, DatasetDetail } from '../../api/types';
import type { ChartSpec } from '../../api/workspaceTypes';

const MEASURE_HINTS = ['revenue', 'sales', 'amount', 'total', 'value', 'price', 'profit', 'income'];
const SPEND_HINTS = ['spend', 'cost', 'budget', 'expense'];
const CATEGORY_HINTS = ['category', 'product', 'channel', 'region', 'segment', 'type', 'source'];
const HIST_HINTS = ['order_value', 'order value', 'amount', 'value', 'price'];
export const MAX_CATEGORY_CARDINALITY = 50;
export const PIE_MAX_SLICES = 8;
/** Backend maximum for chart `limit` (GenerateChartDataRequest). */
export const MAX_CHART_POINTS = 50;

export interface SuggestedChart {
  spec: ChartSpec;
  rationale: string;
}

export function humanize(name: string): string {
  const words = name.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}

function rank(name: string, hints: string[]): number {
  const lowered = name.toLowerCase();
  const idx = hints.findIndex((h) => lowered.includes(h));
  return idx === -1 ? hints.length : idx;
}

/** Name-based ID detection; uniqueness alone is not evidence (revenue can be unique). */
export function isIdentifier(name: string): boolean {
  const lowered = name.toLowerCase().trim();
  return ['id', 'index', 'key'].includes(lowered) || /(_id| id|_key|_no)$/.test(lowered);
}

const byRank = (hints: string[]) => (a: ColumnProfile, b: ColumnProfile) => rank(a.name, hints) - rank(b.name, hints);

export function planCharts(dataset: Pick<DatasetDetail, 'profile'>): SuggestedChart[] {
  const cols = dataset.profile.columns;
  const numeric = cols.filter((c) => c.semantic_type === 'numeric' && !isIdentifier(c.name)).sort(byRank(MEASURE_HINTS));
  const temporal = cols.filter((c) => c.semantic_type === 'datetime');
  const categorical = cols
    .filter((c) => (c.semantic_type === 'categorical' || c.semantic_type === 'boolean') && c.unique_count >= 2 && c.unique_count <= MAX_CATEGORY_CARDINALITY && !isIdentifier(c.name))
    .sort(byRank(CATEGORY_HINTS));
  const spend = numeric.filter((c) => rank(c.name, SPEND_HINTS) < SPEND_HINTS.length).sort(byRank(SPEND_HINTS));
  const measures = numeric.filter((c) => !spend.includes(c));
  const measure = (measures.length > 0 ? measures : numeric)[0];
  const plan: SuggestedChart[] = [];

  const time = temporal[0];
  if (time) {
    plan.push({
      spec: measure
        ? { chart_type: 'line', title: `Monthly ${humanize(measure.name)}`, x_column: time.name, y_column: measure.name, aggregation: 'sum', date_grain: 'month', limit: MAX_CHART_POINTS }
        : { chart_type: 'line', title: `Rows per month`, x_column: time.name, aggregation: 'count', date_grain: 'month', limit: MAX_CHART_POINTS },
      rationale: measure ? `Monthly total of '${measure.name}' over '${time.name}'.` : `Monthly row count over '${time.name}'.`,
    });
  }

  for (const cat of categorical.slice(0, 2)) {
    plan.push({
      spec: measure
        ? { chart_type: 'bar', title: `${humanize(measure.name)} by ${humanize(cat.name)}`, x_column: cat.name, y_column: measure.name, aggregation: 'sum', limit: 15, sort: 'desc' }
        : { chart_type: 'bar', title: `Rows by ${humanize(cat.name)}`, x_column: cat.name, aggregation: 'count', limit: 15, sort: 'desc' },
      rationale: measure ? `Total '${measure.name}' per '${cat.name}'.` : `Row count per '${cat.name}'.`,
    });
  }

  const pieCat = categorical.find((c) => c.unique_count <= PIE_MAX_SLICES);
  if (pieCat) {
    plan.push({
      spec: {
        chart_type: 'pie',
        title: `Share of ${measure ? humanize(measure.name) : 'rows'} by ${humanize(pieCat.name)}`,
        x_column: pieCat.name,
        y_column: measure?.name ?? null,
        aggregation: measure ? 'sum' : 'count',
        limit: PIE_MAX_SLICES,
        sort: 'desc',
      },
      rationale: `Share of ${measure ? `'${measure.name}'` : 'rows'} by '${pieCat.name}'.`,
    });
  }

  const hist = [...(measures.length > 0 ? measures : numeric)].sort(byRank(HIST_HINTS))[0];
  if (hist) {
    plan.push({
      spec: { chart_type: 'histogram', title: `Distribution of ${humanize(hist.name)}`, x_column: hist.name, bins: 20 },
      rationale: `Distribution of '${hist.name}'.`,
    });
  }

  const spendCol = spend[0];
  if (spendCol && measure && spendCol.name !== measure.name) {
    plan.push({
      spec: { chart_type: 'scatter', title: `${humanize(spendCol.name)} vs ${humanize(measure.name)}`, x_column: spendCol.name, y_column: measure.name, limit: MAX_CHART_POINTS },
      rationale: `'${spendCol.name}' versus '${measure.name}' per row.`,
    });
  }
  return plan;
}
