import { useState } from 'react';
import { Outlet } from 'react-router-dom';

import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { useBackendHealth } from '../../hooks/useBackendHealth';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

/** Persistent application frame: sidebar navigation, header, and routed page content. */
export function AppShell() {
  const [navOpen, setNavOpen] = useState(false);
  const { state: healthState, refresh } = useBackendHealth();
  const { sessionError, syncError, selectionNotice, dismissSelectionNotice } = useWorkspace();

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950 text-slate-100">
      <Sidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
      {navOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 lg:hidden"
          aria-hidden="true"
          onClick={() => setNavOpen(false)}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header healthState={healthState} onToggleNav={() => setNavOpen((v) => !v)} />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 lg:px-8">
            {healthState.status === 'error' ? (
              <ErrorBanner
                title="Backend API unreachable"
                code={healthState.error.code}
                message={healthState.error.message}
                onRetry={refresh}
              />
            ) : null}
            {sessionError ? (
              <ErrorBanner
                title="Workspace session unavailable"
                code={sessionError.code}
                message={`${sessionError.message} Dataset selection will not be saved.`}
              />
            ) : null}
            {syncError ? (
              <ErrorBanner
                title="Dataset selection not saved"
                code={syncError.code}
                message={syncError.message}
              />
            ) : null}
            {selectionNotice ? (
              <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-100">
                <span>{selectionNotice}</span>
                <button type="button" onClick={dismissSelectionNotice} className="text-xs text-amber-300 hover:text-amber-100">
                  Dismiss
                </button>
              </div>
            ) : null}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
