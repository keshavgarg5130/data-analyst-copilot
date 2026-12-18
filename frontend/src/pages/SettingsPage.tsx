import { RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '../components/ui/Button';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { LoadingBlock } from '../components/ui/Skeleton';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useWorkspace } from '../features/workspace/WorkspaceContext';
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
            <Row label="Session ID"><span className="font-mono text-xs">{ws.sessionId ?? '—'}</span></Row>
            <Row label="Selected datasets">{ws.selectedIds.length}</Row>
            <Row label="Pinned charts">{ws.pinnedCharts.length}</Row>
            <Row label="Chat messages">{ws.messages.length}</Row>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void ws.clearConversation()} disabled={ws.messages.length === 0}>Clear conversation</Button>
            <Button icon={<RotateCcw className="h-4 w-4" />} onClick={() => setConfirmReset(true)}>Start new workspace session</Button>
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
          title="Start a new workspace session?"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
              <Button
                variant="primary"
                onClick={() => {
                  setConfirmReset(false);
                  void ws.resetWorkspace();
                }}
              >
                Start new session
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Your dataset selection, pinned charts and conversation will be cleared. Uploaded datasets are kept.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
