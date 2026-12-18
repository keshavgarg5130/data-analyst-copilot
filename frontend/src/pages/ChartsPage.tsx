import { BarChart3, Database, PinOff } from 'lucide-react';
import { Link } from 'react-router-dom';

import { computeChart, getChartSuggestions } from '../api/datasets';
import type { DatasetSummary } from '../api/types';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageHeader } from '../components/ui/PageHeader';
import { Skeleton } from '../components/ui/Skeleton';
import { ChartBuilder } from '../features/charts/ChartBuilder';
import { ChartCard } from '../features/charts/ChartCard';
import { DatasetSelector } from '../features/datasets/DatasetSelector';
import { useWorkspace, type PinnedChart } from '../features/workspace/WorkspaceContext';
import { useAsync } from '../hooks/useAsync';

const GRID = 'grid gap-4 md:grid-cols-2 2xl:grid-cols-3';

function ChartSkeleton() {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4" role="status" aria-label="Loading chart">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="mt-2 h-3 w-1/3" />
      <Skeleton className="mt-4 h-52 w-full" />
    </div>
  );
}

function PinnedChartView({ pinned, dataset }: { pinned: PinnedChart; dataset: DatasetSummary | undefined }) {
  const { unpinChart } = useWorkspace();
  const key = dataset ? `${pinned.id}:${dataset.updated_at}` : null;
  const { state, reload } = useAsync((signal) => computeChart(pinned.datasetId, pinned.spec, signal), key);

  if (!dataset) {
    return (
      <div className="flex flex-col justify-between rounded-xl border border-dashed border-slate-800 p-4 text-sm text-slate-400">
        <p>The dataset for this chart was deleted.</p>
        <Button size="sm" className="mt-3 self-start" icon={<PinOff className="h-3.5 w-3.5" />} onClick={() => unpinChart(pinned.id)}>
          Remove
        </Button>
      </div>
    );
  }
  if (state.status === 'loading') return <ChartSkeleton />;
  if (state.status === 'error') {
    return <ErrorBanner title="Chart failed to load" code={state.error.code} message={state.error.message} onRetry={reload} />;
  }
  return <ChartCard chart={state.data} onUnpin={() => unpinChart(pinned.id)} />;
}

function SuggestedCharts({ dataset }: { dataset: DatasetSummary }) {
  const { pinChart } = useWorkspace();
  const { state, reload } = useAsync((signal) => getChartSuggestions(dataset.id, signal), `${dataset.id}:${dataset.updated_at}`);

  return (
    <section aria-label={`Suggested charts for ${dataset.name}`} className="space-y-3">
      <h3 className="text-sm font-medium text-slate-300">
        {dataset.name}
        <span className="ml-2 text-xs font-normal text-slate-500">computed from {dataset.row_count.toLocaleString()} rows</span>
      </h3>
      {state.status === 'loading' ? (
        <div className={GRID}>
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      ) : state.status === 'error' ? (
        <ErrorBanner title={`Could not compute charts for ${dataset.name}`} code={state.error.code} message={state.error.message} onRetry={reload} />
      ) : state.data.charts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-800 px-4 py-6 text-center text-sm text-slate-500">
          No suitable columns for automatic charts in this dataset. Use the chart builder above to choose columns.
        </p>
      ) : (
        <div className={GRID}>
          {state.data.charts.map((chart, i) => (
            <ChartCard key={`${chart.title}-${i}`} chart={chart} onPin={() => pinChart(dataset.id, chart.spec)} />
          ))}
        </div>
      )}
    </section>
  );
}

export function ChartsPage() {
  const { datasets, selectedDatasets, datasetById, activeId, pinnedCharts, pinChart } = useWorkspace();
  const hasDatasets = datasets.status === 'success' && datasets.data.length > 0;
  const active = activeId ? datasetById.get(activeId) : undefined;
  const ordered = active ? [active, ...selectedDatasets.filter((d) => d.id !== active.id)] : selectedDatasets;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Charts & Analytics"
        description="Visualizations computed by the backend from your uploaded datasets."
        actions={<DatasetSelector />}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-800 bg-slate-900/40 px-4 py-2.5 text-xs text-slate-400" data-testid="analysis-context">
        <span>
          Analysis context: <span className="font-medium text-slate-200">{selectedDatasets.length}</span> dataset
          {selectedDatasets.length === 1 ? '' : 's'}
        </span>
        <span>
          Active: <span className="font-medium text-slate-200">{active?.name ?? 'none'}</span>
        </span>
        <span>
          Pinned charts: <span className="font-medium text-slate-200">{pinnedCharts.length}</span>
        </span>
      </div>

      {datasets.status === 'loading' ? (
        <div className={GRID}>
          <ChartSkeleton />
          <ChartSkeleton />
          <ChartSkeleton />
        </div>
      ) : datasets.status === 'error' ? (
        <ErrorBanner title="Could not load datasets" code={datasets.error.code} message={datasets.error.message} />
      ) : !hasDatasets ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No data to visualize yet"
          description="Upload CSV files to generate charts such as trends over time, totals by category, distributions and correlations."
          action={<Link to="/datasets" className="text-sm font-medium text-indigo-300 hover:underline">Go to Datasets →</Link>}
        />
      ) : (
        <>
          <ChartBuilder datasets={datasets.data} defaultDatasetId={activeId} onCreate={pinChart} />

          <section aria-label="Pinned charts" className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">Pinned charts</h2>
            {pinnedCharts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-800 px-4 py-6 text-center text-sm text-slate-500">
                Charts you build or pin from the suggestions below appear here and stay available for this workspace session.
              </p>
            ) : (
              <div className={GRID}>
                {pinnedCharts.map((p) => (
                  <PinnedChartView key={p.id} pinned={p} dataset={datasetById.get(p.datasetId)} />
                ))}
              </div>
            )}
          </section>

          <section aria-label="Suggested charts" className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-100">Suggested from selected datasets</h2>
            {ordered.length === 0 ? (
              <EmptyState
                icon={<Database className="h-5 w-5" />}
                title="No datasets selected"
                description="Select one or more datasets with the picker above to see suggested charts."
              />
            ) : (
              ordered.map((d) => <SuggestedCharts key={d.id} dataset={d} />)
            )}
          </section>
        </>
      )}
    </div>
  );
}
