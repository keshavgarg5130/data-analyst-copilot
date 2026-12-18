import { Check, ChevronDown, Database, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { formatNumber } from '../../utils/format';
import { useWorkspace } from '../workspace/WorkspaceContext';

/**
 * Compact multi-dataset picker shared by Copilot, Charts and Quality pages.
 * Selection is workspace-wide, so changes here apply on every page.
 */
export function DatasetSelector() {
  const {
    datasets,
    selectedIds,
    activeId,
    datasetById,
    toggleDataset,
    selectAll,
    clearSelection,
    setActive,
  } = useWorkspace();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const active = activeId ? datasetById.get(activeId) : undefined;
  const label =
    selectedIds.length === 0
      ? 'Select datasets'
      : `${active?.filename ?? 'Datasets'}${selectedIds.length > 1 ? ` +${selectedIds.length - 1}` : ''}`;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 max-w-xs items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-200 hover:border-slate-600"
      >
        <Database className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="truncate">{label}</span>
        <span className="rounded bg-slate-800 px-1.5 text-xs tabular-nums text-slate-300" aria-label={`${selectedIds.length} selected`}>
          {selectedIds.length}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
      </button>

      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-lg border border-slate-700 bg-slate-900 shadow-xl" role="group" aria-label="Dataset selection">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
            <span className="text-slate-400">{selectedIds.length} selected</span>
            <div className="flex gap-2">
              <button type="button" className="text-indigo-300 hover:text-indigo-200" onClick={selectAll}>
                Select all
              </button>
              <button type="button" className="text-slate-400 hover:text-slate-200" onClick={clearSelection}>
                Clear
              </button>
            </div>
          </div>
          {datasets.status === 'loading' ? (
            <p className="px-3 py-4 text-sm text-slate-400">Loading datasets…</p>
          ) : datasets.status === 'error' ? (
            <p className="px-3 py-4 text-sm text-rose-300">{datasets.error.message}</p>
          ) : datasets.data.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-400">
              No datasets yet.{' '}
              <Link to="/datasets" className="text-indigo-300 hover:underline">
                Upload CSV files
              </Link>
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {datasets.data.map((d) => {
                const checked = selectedIds.includes(d.id);
                const isActive = activeId === d.id;
                return (
                  <li key={d.id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-slate-800/60">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDataset(d.id)}
                        className="h-4 w-4 accent-indigo-500"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-slate-200">{d.filename}</span>
                        <span className="block text-xs text-slate-500">
                          {formatNumber(d.row_count)} rows · {d.column_count} cols
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setActive(d.id)}
                      aria-pressed={isActive}
                      aria-label={isActive ? `${d.filename} is the active dataset` : `Set ${d.filename} as active dataset`}
                      title={isActive ? 'Active dataset' : 'Set as active'}
                      className={`rounded p-1 ${isActive ? 'text-amber-300' : 'text-slate-600 hover:text-slate-300'}`}
                    >
                      {isActive ? <Star className="h-4 w-4 fill-current" /> : <Check className="h-4 w-4" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
