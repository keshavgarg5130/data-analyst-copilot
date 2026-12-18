import { Database, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { toErrorShape } from '../utils/errors';
import { datasetsApi } from '../api/datasets';
import type { DatasetSummary } from '../api/types';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { LoadingBlock } from '../components/ui/Skeleton';
import { DatasetProfilePanel } from '../features/datasets/DatasetProfilePanel';
import { DatasetTable } from '../features/datasets/DatasetTable';
import { UploadPanel } from '../features/datasets/UploadPanel';
import { useWorkspace } from '../features/workspace/WorkspaceContext';
import { useSystemInfo } from '../hooks/useSystemInfo';

export function DatasetsPage() {
  const ws = useWorkspace();
  const system = useSystemInfo();
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DatasetSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<{ code: string; message: string } | null>(null);

  const maxUploadMb = system.state.status === 'success' ? system.state.data.max_upload_mb : null;
  const profileId = viewingId && ws.datasetById.has(viewingId) ? viewingId : ws.activeId;

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await datasetsApi.delete(pendingDelete.id);
      if (viewingId === pendingDelete.id) setViewingId(null);
      setPendingDelete(null);
      await ws.refreshDatasets();
    } catch (err: unknown) {
      setDeleteError(toErrorShape(err, 'The request failed.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Datasets"
        description="Upload CSV files, choose which datasets the Copilot analyzes, and inspect their profiles."
        actions={
          <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => void ws.refreshDatasets()}>
            Refresh
          </Button>
        }
      />

      <UploadPanel maxUploadMb={maxUploadMb} onUploaded={ws.registerUploaded} />

      <Panel
        title="Workspace datasets"
        subtitle={
          ws.datasets.status === 'success'
            ? `${ws.datasets.data.length} available · ${ws.selectedIds.length} selected for analysis`
            : undefined
        }
        bodyClassName="p-0"
        headerAction={
          ws.datasets.status === 'success' && ws.datasets.data.length > 0 ? (
            <>
              <Button size="sm" variant="ghost" onClick={ws.selectAll}>Select all</Button>
              <Button size="sm" variant="ghost" onClick={ws.clearSelection} disabled={ws.selectedIds.length === 0}>
                Clear selection
              </Button>
            </>
          ) : null
        }
      >
        {ws.datasets.status === 'loading' ? (
          <div className="p-5">
            <LoadingBlock label="Loading datasets" rows={4} />
          </div>
        ) : ws.datasets.status === 'error' ? (
          <div className="p-5">
            <ErrorBanner title="Could not load datasets" code={ws.datasets.error.code} message={ws.datasets.error.message} onRetry={() => void ws.refreshDatasets()} />
          </div>
        ) : ws.datasets.data.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Database className="h-5 w-5" />} title="No datasets yet" description="Upload one or more CSV files above. Each file becomes a dataset you can select for AI analysis, charts and quality checks." />
          </div>
        ) : (
          <DatasetTable
            datasets={ws.datasets.data}
            selectedIds={ws.selectedIds}
            activeId={ws.activeId}
            viewingId={profileId}
            onToggle={ws.toggleDataset}
            onSelectAll={ws.selectAll}
            onClear={ws.clearSelection}
            onSetActive={ws.setActive}
            onView={setViewingId}
            onDelete={(d) => {
              setDeleteError(null);
              setPendingDelete(d);
            }}
          />
        )}
      </Panel>

      {profileId ? <DatasetProfilePanel key={profileId} datasetId={profileId} /> : null}

      {pendingDelete ? (
        <Modal
          title="Delete dataset?"
          onClose={() => !deleting && setPendingDelete(null)}
          footer={
            <>
              <Button onClick={() => setPendingDelete(null)} disabled={deleting}>Cancel</Button>
              <Button variant="danger" onClick={() => void confirmDelete()} disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete dataset'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            <span className="font-medium text-slate-100">{pendingDelete.filename}</span> and its stored data will be
            permanently removed. It will also be removed from every analysis selection.
          </p>
          {deleteError ? (
            <div className="mt-3">
              <ErrorBanner title="Delete failed" code={deleteError.code} message={deleteError.message} />
            </div>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
