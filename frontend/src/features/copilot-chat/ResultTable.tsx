import { Table2 } from 'lucide-react';

import type { JsonValue, TableData } from '../../api/types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatNumber } from '../../utils/format';

interface ResultTableProps {
  table: TableData;
  /** Heading shown above the table; defaults to "Results". */
  label?: string;
}

function formatCellValue(value: JsonValue | undefined): string {
  if (value === undefined || value === null) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function ResultTable({ table, label = 'Results' }: ResultTableProps) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
          <Table2 className="h-3.5 w-3.5 text-indigo-400" />
          {label}
        </span>
        <div className="flex items-center gap-2">
          <StatusBadge tone="neutral">
            {formatNumber(table.row_count)} row{table.row_count === 1 ? '' : 's'}
          </StatusBadge>
          {table.truncated ? <StatusBadge tone="warning">Truncated</StatusBadge> : null}
        </div>
      </div>

      {table.columns.length === 0 ? (
        <p className="text-xs text-slate-400">No columns were returned.</p>
      ) : (
        <div className="max-h-72 overflow-auto rounded-lg border border-slate-800">
          <table className="min-w-full divide-y divide-slate-800 text-left text-xs">
            <thead className="sticky top-0 bg-slate-950/95 text-[11px] uppercase tracking-wide text-slate-400">
              <tr>
                {table.columns.map((column) => (
                  <th key={column} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {table.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={table.columns.length}
                    className="px-3 py-4 text-center text-xs text-slate-400"
                  >
                    No rows returned.
                  </td>
                </tr>
              ) : (
                table.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {table.columns.map((column) => (
                      <td
                        key={`${rowIndex}-${column}`}
                        className="max-w-xs whitespace-nowrap px-3 py-2 text-slate-200"
                      >
                        {formatCellValue(row[column])}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {table.truncated ? (
        <p role="status" className="text-[11px] text-amber-200">
          Showing the first {formatNumber(table.rows.length)} row(s); additional rows were omitted
          by the query limit.
        </p>
      ) : null}
    </div>
  );
}
