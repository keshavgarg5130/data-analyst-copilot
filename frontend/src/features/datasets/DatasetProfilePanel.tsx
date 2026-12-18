import { datasetsApi } from '../../api/datasets';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { LoadingBlock } from '../../components/ui/Skeleton';
import { useAsync } from '../../hooks/useAsync';
import { DatasetProfileView } from './DatasetProfileView';
import { DatasetSamplePreview } from './DatasetSamplePreview';

/** Loads a dataset's stored profile (phase 3 profile view) plus a sample-rows preview. */
export function DatasetProfilePanel({ datasetId }: { datasetId: string }) {
  const { state, reload } = useAsync((signal) => datasetsApi.get(datasetId, signal), datasetId);
  if (state.status === 'loading') return <LoadingBlock label="Loading dataset profile" rows={4} />;
  if (state.status === 'error') {
    return <ErrorBanner title="Profile unavailable" code={state.error.code} message={state.error.message} onRetry={reload} />;
  }
  return (
    <div className="space-y-4">
      <DatasetProfileView dataset={state.data} />
      <DatasetSamplePreview datasetId={datasetId} />
    </div>
  );
}
