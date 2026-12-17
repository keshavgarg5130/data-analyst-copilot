import { Calendar, Database, Hash, Table2 } from 'lucide-react';

import type { ColumnProfile, DatasetDetail } from '../../api/types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatBytes, formatDateTime, formatMetricNumber, formatNumber, formatPercentage } from '../../utils/format';

interface DatasetProfileViewProps {
  dataset: DatasetDetail;
}

function renderColumnStatistics(column: ColumnProfile): string {
  if (column.numeric_stats) {
    const stats = column.numeric_stats;
    return [
      `Min ${formatMetricNumber(stats.min)}`,
      `Max ${formatMetricNumber(stats.max)}`,
      `Mean ${formatMetricNumber(stats.mean)}`,
      `Median ${formatMetricNumber(stats.median)}`,
      `Std ${formatMetricNumber(stats.std)}`,
    ].join(' · ');
  }
  if (column.categorical_stats && column.categorical_stats.top_values.length > 0) {
    return `Top: ${column.categorical_stats.top_values
      .map((entry) => `${String(entry.value)} (${formatNumber(entry.count)})`)
      .join(', ')}`;
  }
  if (column.date_like) {
    return 'Date-like values detected';
  }
  return '—';
}

export function DatasetProfileView({ dataset }: DatasetProfileViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{dataset.filename}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span>{formatNumber(dataset.row_count)} rows</span>
            <span>·</span>
            <span>{formatNumber(dataset.column_count)} columns</span>
            <span>·</span>
            <span>{formatBytes(dataset.file_size)}</span>
            <span>·</span>
            <span>Uploaded {formatDateTime(dataset.created_at)}</span>
          </p>
        </div>
        <StatusBadge tone="accent">Dataset Profile</StatusBadge>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-slate-400">
            <Table2 className="h-3.5 w-3.5 text-indigo-400" />
            Rows
          </div>
          <p className="mt-1.5 text-lg font-semibold text-slate-100">
            {formatNumber(dataset.profile.row_count)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-indigo-400" />
            Columns
          </div>
          <p className="mt-1.5 text-lg font-semibold text-slate-100">
            {formatNumber(dataset.profile.column_count)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-slate-400">
            <Database className="h-3.5 w-3.5 text-indigo-400" />
            Duplicate Rows
          </div>
          <p className="mt-1.5 text-lg font-semibold text-slate-100">
            {formatNumber(dataset.profile.duplicate_row_count)}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
          <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wide text-slate-400">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Column
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Type
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Missing
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Unique
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Statistics
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {dataset.profile.columns.map((column) => (
              <tr key={column.name} className="align-top">
                <td className="px-3 py-2.5 font-medium text-slate-200">{column.name}</td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] text-slate-400">{column.dtype}</span>
                    <StatusBadge tone="neutral">{column.semantic_type}</StatusBadge>
                    {column.date_like ? <StatusBadge tone="accent">date-like</StatusBadge> : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Hash className="h-3 w-3 text-slate-500" />
                    {formatNumber(column.missing_count)} ({formatPercentage(column.missing_percentage)})
                  </span>
                </td>
                <td className="px-3 py-2.5 text-slate-300">{formatNumber(column.unique_count)}</td>
                <td className="px-3 py-2.5 text-slate-300">{renderColumnStatistics(column)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
