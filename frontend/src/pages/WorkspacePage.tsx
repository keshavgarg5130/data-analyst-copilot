import { useState } from 'react';
import { Server, ShieldCheck } from 'lucide-react';

import { ChartCard } from '../components/charts/ChartCard';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Panel } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { AnalysisWorkspace } from '../features/copilot-chat/AnalysisWorkspace';
import { DatasetSection } from '../features/datasets/DatasetSection';
import { Header } from '../features/layout/Header';
import { Sidebar, type WorkspaceSection } from '../features/layout/Sidebar';
import { useBackendHealth } from '../hooks/useBackendHealth';

export function WorkspacePage() {
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('workspace');
  const { state: healthState, refresh } = useBackendHealth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 lg:flex-row">
      <Sidebar activeSection={activeSection} onSelectSection={setActiveSection} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header healthState={healthState} onRefreshHealth={refresh} />

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-6">
          {healthState.status === 'error' ? (
            <ErrorBanner
              title="Backend API Unreachable"
              code={healthState.error.code}
              message={healthState.error.message}
              onRetry={refresh}
            />
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            <Panel title="Backend Service" subtitle="/api/v1/health">
              {healthState.status === 'loading' ? (
                <p className="text-xs text-slate-400">Connecting to FastAPI backend...</p>
              ) : healthState.status === 'success' ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Status</span>
                    <StatusBadge tone="success">{healthState.data.status}</StatusBadge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Version</span>
                    <span className="font-mono text-slate-200">{healthState.data.version}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Environment</span>
                    <span className="text-slate-200">{healthState.data.environment}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-rose-300">
                  Unavailable ({healthState.error.code}). Verify the FastAPI server is running.
                </p>
              )}
            </Panel>

            <Panel title="Metadata Persistence" subtitle="SQLite + SQLAlchemy 2.0">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Server className="h-3.5 w-3.5 text-indigo-400" />
                  Database Check
                </span>
                {healthState.status === 'success' ? (
                  <StatusBadge tone="success">{healthState.data.database}</StatusBadge>
                ) : healthState.status === 'loading' ? (
                  <StatusBadge tone="accent">checking</StatusBadge>
                ) : (
                  <StatusBadge tone="danger">unknown</StatusBadge>
                )}
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Stores dataset registries, session threads, and query execution logs.
              </p>
            </Panel>

            <Panel title="Analytical Guardrails" subtitle="DuckDB + Controlled Tools">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Execution Policy
                </span>
                <StatusBadge tone="accent">Read-Only SQL</StatusBadge>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                LLM integration remains decoupled behind an abstract provider interface until Phase 3.
              </p>
            </Panel>
          </div>

          {activeSection === 'workspace' || activeSection === 'datasets' ? (
            <DatasetSection />
          ) : null}

          {activeSection === 'workspace' || activeSection === 'sessions' ? (
            <div className="grid gap-6 xl:grid-cols-2">
              <AnalysisWorkspace />
              <ChartCard
                title="Result Visualization"
                subtitle="Powered by Recharts"
                data={[]}
              />
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}
