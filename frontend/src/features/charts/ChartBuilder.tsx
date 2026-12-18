import { Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

import { toErrorShape } from '../../utils/errors';
import { datasetsApi } from '../../api/datasets';
import type { DatasetSummary } from '../../api/types';
import { generateChart } from '../../api/workspace';
import type { Aggregation, ChartSpec, ChartType, DateGrain } from '../../api/workspaceTypes';
import { Button } from '../../components/ui/Button';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { useAsync } from '../../hooks/useAsync';
import { MAX_CHART_POINTS, humanize } from './suggestions';

interface ChartBuilderProps {
  datasets: DatasetSummary[];
  defaultDatasetId: string | null;
  onCreate: (datasetId: string, spec: ChartSpec) => void;
}

const SELECT =
  'h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-sm text-slate-200 focus:border-indigo-400 focus:outline-none';

/** Build a chart from explicit column choices; the backend validates and computes it. */
export function ChartBuilder({ datasets, defaultDatasetId, onCreate }: ChartBuilderProps) {
  const [datasetId, setDatasetId] = useState(defaultDatasetId ?? datasets[0]?.id ?? '');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xField, setXField] = useState('');
  const [yField, setYField] = useState('');
  const [aggregation, setAggregation] = useState<Aggregation>('sum');
  const [grain, setGrain] = useState<DateGrain>('month');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!datasets.some((d) => d.id === datasetId)) setDatasetId(defaultDatasetId ?? datasets[0]?.id ?? '');
  }, [datasets, datasetId, defaultDatasetId]);

  const detail = useAsync((signal) => datasetsApi.get(datasetId, signal), datasetId || null);
  const columns = useMemo(() => (detail.state.status === 'success' ? detail.state.data.columns : []), [detail.state]);
  const numeric = columns.filter((c) => c.semantic_type === 'numeric');
  const needsNumericX = chartType === 'histogram' || chartType === 'scatter';
  const xOptions = needsNumericX ? numeric : chartType === 'line' ? columns.filter((c) => c.semantic_type === 'datetime') : columns;
  const usesY = chartType !== 'histogram';
  const yRequired = chartType === 'scatter' || (usesY && aggregation !== 'count');

  useEffect(() => {
    setXField('');
    setYField('');
  }, [datasetId, chartType]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const y = usesY && yField ? yField : null;
    const grouped = chartType === 'bar' || chartType === 'pie' || chartType === 'line';
    const agg: Aggregation | null = grouped ? (y ? aggregation : 'count') : null;
    const title =
      chartType === 'histogram'
        ? `Distribution of ${humanize(xField)}`
        : chartType === 'scatter'
          ? `${humanize(xField)} vs ${humanize(y ?? '')}`
          : `${y ? `${humanize(agg ?? 'sum')} of ${humanize(y)}` : 'Rows'} by ${humanize(xField)}${chartType === 'line' ? ` (${grain})` : ''}`;
    const spec: ChartSpec = {
      chart_type: chartType,
      title: title.slice(0, 120),
      x_column: xField,
      y_column: y,
      aggregation: agg,
      date_grain: chartType === 'line' ? grain : null,
      limit: chartType === 'line' || chartType === 'scatter' ? MAX_CHART_POINTS : 20,
      // Bars and pies read best largest-first; time series keep chronological order.
      sort: chartType === 'bar' || chartType === 'pie' ? 'desc' : 'none',
      ...(chartType === 'histogram' ? { bins: 20 } : {}),
    };
    setSubmitting(true);
    setError(null);
    try {
      await generateChart(datasetId, spec); // validate against real data before pinning
      onCreate(datasetId, spec);
      setXField('');
      setYField('');
    } catch (err: unknown) {
      setError(toErrorShape(err, 'The request failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Panel title="Build a chart" subtitle="Pick columns from a dataset; results are computed by the backend from the stored data.">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
        <label className="text-xs text-slate-400 lg:col-span-2">
          Dataset
          <select aria-label="Chart dataset" className={`${SELECT} mt-1`} value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>{d.filename}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          Chart type
          <select aria-label="Chart type" className={`${SELECT} mt-1`} value={chartType} onChange={(e) => setChartType(e.target.value as ChartType)}>
            <option value="bar">Bar</option>
            <option value="line">Line (time series)</option>
            <option value="pie">Pie</option>
            <option value="scatter">Scatter</option>
            <option value="histogram">Histogram</option>
          </select>
        </label>
        <label className="text-xs text-slate-400">
          {needsNumericX ? 'X (numeric)' : chartType === 'line' ? 'X (date/time)' : 'Group by'}
          <select aria-label="X field" className={`${SELECT} mt-1`} value={xField} onChange={(e) => setXField(e.target.value)} required>
            <option value="">Select…</option>
            {xOptions.map((c) => (
              <option key={c.name} value={c.name}>{c.name}</option>
            ))}
          </select>
        </label>
        {usesY ? (
          <label className="text-xs text-slate-400">
            {chartType === 'scatter' ? 'Y (numeric)' : 'Measure'}
            <select aria-label="Y field" className={`${SELECT} mt-1`} value={yField} onChange={(e) => setYField(e.target.value)} required={yRequired}>
              <option value="">{yRequired ? 'Select…' : 'Rows (count)'}</option>
              {numeric.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
        ) : null}
        {chartType === 'bar' || chartType === 'pie' || chartType === 'line' ? (
          <label className="text-xs text-slate-400">
            Aggregation
            <select aria-label="Aggregation" className={`${SELECT} mt-1`} value={aggregation} onChange={(e) => setAggregation(e.target.value as Aggregation)}>
              <option value="sum">Sum</option>
              <option value="avg">Average</option>
              <option value="count">Count</option>
              <option value="min">Min</option>
              <option value="max">Max</option>
              <option value="median">Median</option>
            </select>
          </label>
        ) : null}
        {chartType === 'line' ? (
          <label className="text-xs text-slate-400">
            Time grain
            <select aria-label="Time grain" className={`${SELECT} mt-1`} value={grain} onChange={(e) => setGrain(e.target.value as DateGrain)}>
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
              <option value="quarter">Quarter</option>
              <option value="year">Year</option>
            </select>
          </label>
        ) : null}
        <div className="lg:col-span-1">
          <Button type="submit" variant="primary" disabled={!datasetId || !xField || (yRequired && !yField) || submitting} icon={<Plus className="h-4 w-4" />} className="w-full">
            {submitting ? 'Computing…' : 'Add chart'}
          </Button>
        </div>
      </form>
      {chartType === 'line' && xOptions.length === 0 && detail.state.status === 'success' ? (
        <p className="mt-2 text-xs text-slate-500">This dataset has no date/time columns for a time series.</p>
      ) : null}
      {error ? (
        <div className="mt-3">
          <ErrorBanner title="Chart could not be created" code={error.code} message={error.message} />
        </div>
      ) : null}
    </Panel>
  );
}
