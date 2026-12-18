import { Eye, Star, Trash2 } from 'lucide-react';

import type { DatasetSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatBytes, formatDateTime, formatNumber } from '../../utils/format';

interface DatasetTableProps {
  datasets: DatasetSummary[];
  selectedIds: string[];
  activeId: string | null;
  viewingId: string | null;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onSetActive: (id: string) => void;
  onView: (id: string) => void;
  onDelete: (dataset: DatasetSummary) => void;
}

export function DatasetTable({
  datasets,
  selectedIds,
  activeId,
  viewingId,
  onToggle,
  onSelectAll,
  onClear,
  onSetActive,
  onView,
  onDelete,
}: DatasetTableProps) {
  const allSelected = datasets.length > 0 && datasets.every((d) => selectedIds.includes(d.id));
  return (
    <div className="overflow-x-auto">
      <table aria-label="Workspace datasets" className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-slate-800 text-xs text-slate-400">
          <tr>
            <th scope="col" className="w-10 px-4 py-2.5">
              <input
                type="checkbox"
                aria-label={allSelected ? 'Clear selection' : 'Select all datasets'}
                checked={allSelected}
                onChange={() => (allSelected ? onClear() : onSelectAll())}
                className="h-4 w-4 accent-indigo-500"
              />
            </th>
            <th scope="col" className="px-2 py-2.5 font-medium">Dataset</th>
            <th scope="col" className="px-2 py-2.5 text-right font-medium">Rows</th>
            <th scope="col" className="px-2 py-2.5 text-right font-medium">Columns</th>
            <th scope="col" className="px-2 py-2.5 text-right font-medium">Size</th>
            <th scope="col" className="px-2 py-2.5 font-medium">Uploaded</th>
            <th scope="col" className="px-2 py-2.5 font-medium">Status</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {datasets.map((d) => {
            const selected = selectedIds.includes(d.id);
            const active = activeId === d.id;
            return (
              <tr key={d.id} className={viewingId === d.id ? 'bg-slate-800/40' : 'hover:bg-slate-900'}>
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${d.filename}`}
                    checked={selected}
                    onChange={() => onToggle(d.id)}
                    className="h-4 w-4 accent-indigo-500"
                  />
                </td>
                <td className="max-w-[260px] px-2 py-2.5">
                  <button type="button" onClick={() => onView(d.id)} className="block max-w-full truncate text-left font-medium text-slate-100 hover:text-indigo-300">
                    {d.filename}
                  </button>
                  <span className="block truncate font-mono text-xs text-slate-500">{d.id.slice(0, 8)}</span>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{formatNumber(d.row_count)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{d.column_count}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-400">{formatBytes(d.file_size)}</td>
                <td className="px-2 py-2.5 text-slate-400">{formatDateTime(d.created_at)}</td>
                <td className="px-2 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge tone="success">Ready</StatusBadge>
                    {active ? <StatusBadge tone="warning">Active</StatusBadge> : selected ? <StatusBadge tone="accent">Selected</StatusBadge> : null}
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-pressed={active}
                      aria-label={active ? `${d.filename} is the active dataset` : `Set ${d.filename} as active dataset`}
                      onClick={() => onSetActive(d.id)}
                      icon={<Star className={`h-3.5 w-3.5 ${active ? 'fill-amber-300 text-amber-300' : ''}`} />}
                    />
                    <Button size="sm" variant="ghost" aria-label={`View profile of ${d.filename}`} onClick={() => onView(d.id)} icon={<Eye className="h-3.5 w-3.5" />} />
                    <Button size="sm" variant="ghost" aria-label={`Delete ${d.filename}`} onClick={() => onDelete(d)} icon={<Trash2 className="h-3.5 w-3.5" />} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
