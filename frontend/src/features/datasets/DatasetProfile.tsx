import { getDataset } from '../../api/datasets';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { LoadingBlock } from '../../components/ui/Skeleton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAsync } from '../../hooks/useAsync';
import { formatCell, formatNumber, round } from '../../utils/format';

const KIND_TONE = { numeric: 'accent', temporal: 'warning', boolean: 'success', text: 'neutral' } as const;

/** Column profile and sample rows for one dataset, loaded from GET /datasets/{id}. */
export function DatasetProfile({ datasetId }: { datasetId: string }) {
  const { state, reload } = useAsync((signal) => getDataset(datasetId, signal), datasetId);

  if (state.status === 'loading') {
    return (
      <Panel title="Dataset profile">
        <LoadingBlock label="Loading dataset profile" rows={6} />
      </Panel>
    );
  }
  if (state.status === 'error') {
    return <ErrorBanner title="Could not load dataset profile" code={state.error.code} message={state.error.message} onRetry={reload} />;
  }
  const d = state.data;
  return (
    <div className="space-y-4">
      <Panel
        title={d.name}
        subtitle={`${formatNumber(d.row_count)} rows · ${d.column_count} columns · ${d.original_filename}`}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Column</th>
                <th scope="col" className="px-2 py-2 font-medium">Type</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Missing</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Unique</th>
                <th scope="col" className="px-2 py-2 font-medium">Min</th>
                <th scope="col" className="px-2 py-2 font-medium">Max</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Mean</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {d.columns.map((c) => (
                <tr key={c.name}>
                  <td className="px-4 py-2 font-medium text-slate-200">{c.name}</td>
                  <td className="px-2 py-2">
                    <StatusBadge tone={KIND_TONE[c.kind]}>{c.dtype}</StatusBadge>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">{formatNumber(c.null_count)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">{formatNumber(c.distinct_count)}</td>
                  <td className="px-2 py-2 text-slate-400">{formatCell(c.min)}</td>
                  <td className="px-2 py-2 text-slate-400">{formatCell(c.max)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-slate-400">
                    {typeof c.mean === 'number' ? formatNumber(round(c.mean)) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="Sample rows"
        subtitle={`Showing ${d.sample_rows.length} of ${formatNumber(d.row_count)} rows`}
        bodyClassName="p-0"
      >
        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-900 text-slate-400">
              <tr>
                {d.columns.map((c) => (
                  <th key={c.name} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono text-slate-300">
              {d.sample_rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="whitespace-nowrap px-3 py-1.5">
                      {formatCell(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
