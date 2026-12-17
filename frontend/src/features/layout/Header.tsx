import { CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react';

import type { AsyncState, HealthResponse } from '../../api/types';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface HeaderProps {
  healthState: AsyncState<HealthResponse>;
  onRefreshHealth: () => void;
}

export function Header({ healthState, onRefreshHealth }: HeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 bg-slate-950/70 px-6 py-4 backdrop-blur">
      <div>
        <h1 className="text-base font-semibold tracking-tight text-slate-100">
          Analytics Control Plane
        </h1>
        <p className="text-xs text-slate-400">
          Local-first tabular analysis workspace with isolated DuckDB execution
        </p>
      </div>

      <div className="flex items-center gap-2.5" aria-live="polite">
        {healthState.status === 'loading' ? (
          <StatusBadge tone="accent">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Checking API...</span>
          </StatusBadge>
        ) : null}

        {healthState.status === 'success' ? (
          <StatusBadge tone="success">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              API Connected · v{healthState.data.version} · DB {healthState.data.database}
            </span>
          </StatusBadge>
        ) : null}

        {healthState.status === 'error' ? (
          <StatusBadge tone="danger">
            <XCircle className="h-3.5 w-3.5" />
            <span>API Disconnected</span>
          </StatusBadge>
        ) : null}

        <button
          type="button"
          onClick={onRefreshHealth}
          aria-label="Refresh backend connection status"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Check
        </button>
      </div>
    </header>
  );
}
