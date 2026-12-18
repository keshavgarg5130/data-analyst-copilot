import { apiRequest, uploadFileWithProgress } from './client';
import type {
  ChartRequest,
  ChartResponse,
  ChartSuggestions,
  DatasetDetail,
  DatasetQuality,
  DatasetSummary,
  Paginated,
} from './types';

const PAGE_SIZE = 100;

/** Fetch every registered dataset, following pagination. */
export async function listAllDatasets(signal?: AbortSignal): Promise<DatasetSummary[]> {
  const items: DatasetSummary[] = [];
  let offset = 0;
  for (;;) {
    const page = await apiRequest<Paginated<DatasetSummary>>(
      `/api/v1/datasets?limit=${PAGE_SIZE}&offset=${offset}`,
      { signal },
    );
    items.push(...page.items);
    offset += page.items.length;
    if (page.items.length === 0 || offset >= page.total) {
      return items;
    }
  }
}

export function uploadDataset(
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<DatasetDetail> {
  return uploadFileWithProgress<DatasetDetail>('/api/v1/datasets', file, { onProgress, signal });
}

export function getDataset(id: string, signal?: AbortSignal): Promise<DatasetDetail> {
  return apiRequest<DatasetDetail>(`/api/v1/datasets/${encodeURIComponent(id)}`, { signal });
}

export function deleteDataset(id: string): Promise<void> {
  return apiRequest<void>(`/api/v1/datasets/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getDatasetQuality(id: string, signal?: AbortSignal): Promise<DatasetQuality> {
  return apiRequest<DatasetQuality>(`/api/v1/datasets/${encodeURIComponent(id)}/quality`, {
    signal,
  });
}

export function getChartSuggestions(id: string, signal?: AbortSignal): Promise<ChartSuggestions> {
  return apiRequest<ChartSuggestions>(
    `/api/v1/datasets/${encodeURIComponent(id)}/charts/suggestions`,
    { signal },
  );
}

export function computeChart(
  id: string,
  request: ChartRequest,
  signal?: AbortSignal,
): Promise<ChartResponse> {
  return apiRequest<ChartResponse>(`/api/v1/datasets/${encodeURIComponent(id)}/charts`, {
    method: 'POST',
    body: request,
    signal,
  });
}
