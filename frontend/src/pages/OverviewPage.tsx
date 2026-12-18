import { BarChart3, Columns3, Database, MessageSquareText, Rows3, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';

import { listSessions } from '../api/sessions';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { LoadingBlock, Skeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWorkspace } from '../features/workspace/WorkspaceContext';
import { useAsync } from '../hooks/useAsync';
import { formatBytes, formatCompact, formatDateTime, formatNumber } from '../utils/format';

function QuickLink({ to, icon, title, description }: { to: string; icon: JSX.Element; title: string; description: string }) {
  return (
    <Link to={to} className="group flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition-colors hover:border-slate-600">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-slate-300 group-hover:text-indigo-300">{icon}</span>
      <span>
        <span className="block text-sm font-medium text-slate-100">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-400">{description}</span>
      </span>
    </Link>
  );
}

export function OverviewPage() {
  const { datasets, selectedIds, sessionId, pinnedCharts, refreshDatasets } = useWorkspace();
  const sessions = useAsync((signal) => listSessions(signal), sessionId ?? 'none');

  const items = datasets.status === 'success' ? datasets.data : [];
  const totalRows = items.reduce((sum, d) => sum + d.row_count, 0);
  const totalCols = items.reduce((sum, d) => sum + d.column_count, 0);
  const recent = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="A summary of the datasets and analysis in this workspace." />

      {datasets.status === 'error' ? (
        <ErrorBanner title="Could not load datasets" code={datasets.error.code} message={datasets.error.message} onRetry={() => void refreshDatasets()} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {datasets.status === 'loading' ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[104px] w-full rounded-xl" />)
        ) : (
          <>
            <StatCard label="Datasets" value={formatNumber(items.length)} icon={<Database className="h-4 w-4" />} hint={`${selectedIds.length} selected for analysis`} />
            <StatCard label="Total rows" value={formatCompact(totalRows)} icon={<Rows3 className="h-4 w-4" />} hint={`${formatNumber(totalRows)} across all datasets`} />
            <StatCard label="Total columns" value={formatNumber(totalCols)} icon={<Columns3 className="h-4 w-4" />} />
            <StatCard label="Pinned charts" value={formatNumber(pinnedCharts.length)} icon={<BarChart3 className="h-4 w-4" />} hint="In this workspace session" />
          </>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <QuickLink to="/copilot" icon={<MessageSquareText className="h-4 w-4" />} title="Open AI Copilot" description="Ask questions across selected datasets" />
        <QuickLink to="/charts" icon={<BarChart3 className="h-4 w-4" />} title="Charts & Analytics" description="Explore computed visualizations" />
        <QuickLink to="/datasets" icon={<Upload className="h-4 w-4" />} title="Upload datasets" description="Add one or many CSV files" />
      </div>

      {datasets.status === 'success' && items.length === 0 ? (
        <EmptyState
          icon={<Database className="h-5 w-5" />}
          title="Your workspace is empty"
          description="Upload CSV files to profile them, chart them and analyze them with the Copilot."
          action={<Link to="/datasets" className="text-sm font-medium text-indigo-300 hover:underline">Upload your first dataset →</Link>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel title="Datasets" subtitle="Most recent uploads" bodyClassName="p-0" headerAction={<Link to="/datasets" className="text-xs text-indigo-300 hover:underline">View all</Link>}>
            {datasets.status === 'loading' ? (
              <div className="p-5"><LoadingBlock label="Loading datasets" /></div>
            ) : (
              <ul className="divide-y divide-slate-800/70">
                {recent.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-200">{d.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatNumber(d.row_count)} rows · {d.column_count} columns · {formatBytes(d.file_size_bytes)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {selectedIds.includes(d.id) ? <StatusBadge tone="accent">Selected</StatusBadge> : null}
                      <span className="text-xs text-slate-500">{formatDateTime(d.created_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Recent sessions" subtitle="Analysis workspaces and their dataset context">
            {sessions.state.status === 'loading' ? (
              <LoadingBlock label="Loading sessions" />
            ) : sessions.state.status === 'error' ? (
              <p className="text-sm text-rose-300">{sessions.state.error.message}</p>
            ) : sessions.state.data.items.length === 0 ? (
              <p className="text-sm text-slate-500">No sessions yet.</p>
            ) : (
              <ul className="space-y-3">
                {sessions.state.data.items.slice(0, 5).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate text-slate-200">{s.title}</p>
                      <p className="text-xs text-slate-500">
                        {s.dataset_ids.length} dataset{s.dataset_ids.length === 1 ? '' : 's'} · {formatDateTime(s.updated_at)}
                      </p>
                    </div>
                    {s.id === sessionId ? <StatusBadge tone="success">Current</StatusBadge> : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
