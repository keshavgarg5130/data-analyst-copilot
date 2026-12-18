import { datasetsApi } from '../../api/datasets';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { LoadingBlock } from '../../components/ui/Skeleton';
import { useAsync } from '../../hooks/useAsync';
import { DatasetProfileView } from './DatasetProfileView';

/** Loads a dataset's stored profile and renders it with the phase 3 profile view. */
export function DatasetProfilePanel({ datasetId }: { datasetId: string }) {
  const { state, reload } = useAsync((signal) => datasetsApi.get(datasetId, signal), datasetId);
  if (state.status === 'loading') return <LoadingBlock label="Loading dataset profile" rows={4} />;
  if (state.status === 'error') {
    return <ErrorBanner title="Profile unavailable" code={state.error.code} message={state.error.message} onRetry={reload} />;
  }
  return <DatasetProfileView dataset={state.data} />;
}
