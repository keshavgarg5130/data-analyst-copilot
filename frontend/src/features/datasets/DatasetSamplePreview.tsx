import { datasetsApi } from '../../api/datasets';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { LoadingBlock } from '../../components/ui/Skeleton';
import { useAsync } from '../../hooks/useAsync';
import { ResultTable } from '../copilot-chat/ResultTable';

const SAMPLE_LIMIT = 10;

/** First rows of a dataset, read through the backend's bounded read-only sample endpoint. */
export function DatasetSamplePreview({ datasetId }: { datasetId: string }) {
  const { state, reload } = useAsync(
    (signal) => datasetsApi.sample(datasetId, SAMPLE_LIMIT, signal),
    datasetId,
  );
  if (state.status === 'loading') return <LoadingBlock label="Loading sample rows" rows={3} />;
  if (state.status === 'error') {
    return (
      <ErrorBanner
        title="Sample rows unavailable"
        code={state.error.code}
        message={state.error.message}
        onRetry={reload}
      />
    );
  }
  if (state.data.row_count === 0) {
    return <p className="text-sm text-slate-400">This dataset has no rows to preview.</p>;
  }
  return <ResultTable table={state.data} label={`Sample rows (first ${state.data.row_count})`} />;
}
