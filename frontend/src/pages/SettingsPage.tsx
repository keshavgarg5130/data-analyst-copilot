import { RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '../components/ui/Button';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { LoadingBlock } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { MAX_SELECTED_DATASETS, useWorkspace } from '../features/workspace/WorkspaceContext';
import { useSystemInfo } from '../hooks/useSystemInfo';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-slate-200">{children}</dd>
    </div>
  );
}

export function SettingsPage() {
  const ws = useWorkspace();
  const system = useSystemInfo();
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Workspace preferences and read-only backend configuration." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Workspace">
          <dl className="divide-y divide-slate-800">
            <Row label="Selected datasets">{ws.selectedIds.length} / {MAX_SELECTED_DATASETS}</Row>
            <Row label="Active dataset">{ws.activeId ? (ws.datasetById.get(ws.activeId)?.filename ?? '—') : '—'}</Row>
            <Row label="Pinned charts">{ws.pinnedCharts.length}</Row>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon={<RotateCcw className="h-4 w-4" />} onClick={() => setConfirmReset(true)}>Reset workspace</Button>
          </div>
        </Panel>

        <Panel title="AI provider">
          {system.state.status === 'loading' ? (
            <LoadingBlock label="Loading configuration" />
          ) : system.state.status === 'error' ? (
            <ErrorBanner title="Configuration unavailable" code={system.state.error.code} message={system.state.error.message} onRetry={system.reload} />
          ) : (
            <dl className="divide-y divide-slate-800">
              <Row label="Provider">{system.state.data.llm_provider}</Row>
              <Row label="Model">{system.state.data.llm_model}</Row>
              <Row label="Status">
                {system.state.data.ai_enabled ? <StatusBadge tone="success">Enabled</StatusBadge> : <StatusBadge tone="warning">Not configured</StatusBadge>}
              </Row>
            </dl>
          )}
          <p className="mt-3 text-xs text-slate-500">Provider settings are configured on the backend via environment variables; API keys are never sent to the browser.</p>
        </Panel>

        <Panel title="Backend">
          {system.state.status === 'success' ? (
            <dl className="divide-y divide-slate-800">
              <Row label="Service">{system.state.data.app_name}</Row>
              <Row label="Version">{system.state.data.version}</Row>
              <Row label="Environment">{system.state.data.environment}</Row>
              <Row label="Max upload size">{system.state.data.max_upload_mb} MB per file</Row>
              <Row label="Max query rows">{system.state.data.max_query_rows}</Row>
              <Row label="Max rows per dataset">{system.state.data.max_dataset_rows.toLocaleString()}</Row>
              <Row label="Max columns per dataset">{system.state.data.max_dataset_columns}</Row>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">{system.state.status === 'loading' ? 'Loading…' : 'Unavailable.'}</p>
          )}
        </Panel>

        <Panel title="Appearance">
          <dl className="divide-y divide-slate-800">
            <Row label="Theme">Dark (the only theme currently available)</Row>
          </dl>
        </Panel>
      </div>

      {confirmReset ? (
        <Modal
          title="Reset workspace?"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirmReset(false);
                  ws.resetWorkspace();
                }}
              >
                Reset workspace
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Your dataset selection and pinned charts will be cleared. Uploaded datasets and Copilot sessions are kept; manage sessions on the AI Copilot page.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
