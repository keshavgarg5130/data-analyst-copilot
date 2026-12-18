import { AlertTriangle, CheckCircle2, Info, ShieldCheck, XOctagon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { datasetsApi } from '../api/datasets';
import { detectOutliers } from '../api/workspace';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { LoadingBlock } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';
import { DatasetSelector } from '../features/datasets/DatasetSelector';
import { buildQualityReport, type QualityFinding, type QualityReport as Report } from '../features/quality/buildQuality';
import { useWorkspace } from '../features/workspace/WorkspaceContext';
import { useAsync } from '../hooks/useAsync';
import { formatNumber, round } from '../utils/format';

const SEVERITY = {
  critical: { icon: XOctagon, cls: 'text-rose-300' },
  warning: { icon: AlertTriangle, cls: 'text-amber-300' },
  info: { icon: Info, cls: 'text-sky-300' },
} as const;

function Findings({ findings }: { findings: QualityFinding[] }) {
  if (findings.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-emerald-300">
        <CheckCircle2 className="h-4 w-4" /> No issues detected by the available checks.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {findings.map((f, i) => {
        const { icon: Icon, cls } = SEVERITY[f.severity];
        return (
          <li key={`${f.kind}-${f.column ?? ''}-${i}`} className="flex items-start gap-2.5 text-sm">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} aria-label={f.severity} />
            <span className="text-slate-300">{f.message}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Profile (missing, duplicates, uniqueness) plus IQR outliers for numeric columns. */
async function loadQuality(datasetId: string, signal: AbortSignal): Promise<Report> {
  const dataset = await datasetsApi.get(datasetId, signal);
  const numeric = dataset.profile.columns.filter((c) => c.semantic_type === 'numeric').map((c) => c.name);
  const outliers = numeric.length > 0 ? await detectOutliers(datasetId, numeric, signal) : null;
  return buildQualityReport(dataset, outliers);
}

function QualityReport({ report }: { report: Report }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Rows" value={formatNumber(report.rowCount)} />
        <StatCard label="Columns" value={formatNumber(report.columnCount)} />
        <StatCard label="Missing cells" value={`${report.missingCellPct}%`} hint={`${formatNumber(report.missingCellCount)} empty cells`} />
        <StatCard label="Duplicate rows" value={formatNumber(report.duplicateRowCount)} hint="Exact duplicates of another row" />
      </div>

      <Panel title="Findings" subtitle="Missing values, duplicates, constant columns and 1.5×IQR outliers (numeric columns)">
        <Findings findings={report.findings} />
      </Panel>

      <Panel title="Column quality" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Column</th>
                <th scope="col" className="px-2 py-2 font-medium">Type</th>
                <th scope="col" className="px-2 py-2 font-medium">Missing</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Unique</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Outliers</th>
                <th scope="col" className="px-4 py-2 font-medium">Normal range (1.5×IQR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {report.columns.map((c) => (
                <tr key={c.name}>
                  <td className="px-4 py-2 font-medium text-slate-200">{c.name}</td>
                  <td className="px-2 py-2 font-mono text-xs text-slate-400">{c.dtype}</td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
                        <div className={`h-full ${c.missingPct > 20 ? 'bg-amber-400' : 'bg-indigo-400'}`} style={{ width: `${Math.min(100, c.missingPct)}%` }} />
                      </div>
                      <span className="tabular-nums text-xs text-slate-300">
                        {c.missingPct}% ({formatNumber(c.missingCount)})
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">{formatNumber(c.uniqueCount)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">
                    {c.outlierCount === null ? <span className="text-slate-600" title="Only computed for numeric columns">n/a</span> : formatNumber(c.outlierCount)}
                  </td>
                  <td className="px-4 py-2 text-xs tabular-nums text-slate-400">
                    {c.lowerBound !== null && c.upperBound !== null ? `${round(c.lowerBound, 3)} – ${round(c.upperBound, 3)}` : <span className="text-slate-600">n/a</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

export function QualityPage() {
  const { datasets, selectedDatasets, activeId } = useWorkspace();
  const candidates = selectedDatasets.length > 0 ? selectedDatasets : datasets.status === 'success' ? datasets.data : [];
  const [chosen, setChosen] = useState<string | null>(null);
  const currentId =
    chosen && candidates.some((d) => d.id === chosen)
      ? chosen
      : candidates.some((d) => d.id === activeId)
        ? activeId
        : (candidates[0]?.id ?? null);
  const { state, reload } = useAsync((signal) => loadQuality(currentId as string, signal), currentId);

  return (
    <div className="space-y-6">
      <PageHeader title="Data Quality" description="Measured quality metrics for your datasets. Nothing here is estimated." actions={<DatasetSelector />} />

      {datasets.status === 'loading' ? (
        <LoadingBlock label="Loading datasets" />
      ) : datasets.status === 'error' ? (
        <ErrorBanner title="Could not load datasets" code={datasets.error.code} message={datasets.error.message} />
      ) : candidates.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="No datasets to check"
          description="Upload a CSV file to see missing values, duplicates, column types and outliers."
          action={<Link to="/datasets" className="text-sm text-indigo-300 hover:underline">Go to Datasets →</Link>}
        />
      ) : (
        <>
          <div role="tablist" aria-label="Dataset" className="flex flex-wrap gap-1 border-b border-slate-800">
            {candidates.map((d) => (
              <button
                key={d.id}
                role="tab"
                type="button"
                aria-selected={d.id === currentId}
                onClick={() => setChosen(d.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm ${d.id === currentId ? 'border-indigo-400 text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
              >
                {d.filename}
              </button>
            ))}
          </div>
          {selectedDatasets.length === 0 ? (
            <p className="text-xs text-slate-500">No datasets selected — showing all datasets.</p>
          ) : null}
          {state.status === 'loading' ? (
            <LoadingBlock label="Computing data quality" rows={5} />
          ) : state.status === 'error' ? (
            <ErrorBanner title="Quality report failed" code={state.error.code} message={state.error.message} onRetry={reload} />
          ) : (
            <QualityReport report={state.data} />
          )}
        </>
      )}
    </div>
  );
}
