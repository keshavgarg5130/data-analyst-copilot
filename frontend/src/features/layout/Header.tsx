import { CheckCircle2, Loader2, Menu, XCircle } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import type { AsyncState, HealthResponse } from '../../api/types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { NAV_ITEMS } from './navigation';

interface HeaderProps {
  healthState: AsyncState<HealthResponse>;
  onToggleNav: () => void;
}

export function Header({ healthState, onToggleNav }: HeaderProps) {
  const location = useLocation();
  const { datasetById, activeId, selectedIds } = useWorkspace();
  const current = NAV_ITEMS.find((item) =>
    item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path),
  );
  const active = activeId ? datasetById.get(activeId) : undefined;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-4 backdrop-blur lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleNav}
          aria-label="Toggle navigation"
          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate text-sm text-slate-400">{current?.label ?? 'Not found'}</span>
      </div>

      <div className="flex min-w-0 items-center gap-2" aria-live="polite">
        <span className="hidden truncate text-xs text-slate-400 md:inline" data-testid="context-indicator">
          {active ? (
            <>
              Active: <span className="font-medium text-slate-200">{active.filename}</span>
              {selectedIds.length > 1 ? ` +${selectedIds.length - 1}` : ''}
            </>
          ) : (
            'No dataset selected'
          )}
        </span>
        {healthState.status === 'loading' ? (
          <StatusBadge tone="neutral">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Checking API
          </StatusBadge>
        ) : healthState.status === 'success' ? (
          <StatusBadge tone="success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            API connected
          </StatusBadge>
        ) : (
          <StatusBadge tone="danger">
            <XCircle className="h-3.5 w-3.5" />
            API disconnected
          </StatusBadge>
        )}
      </div>
    </header>
  );
}
