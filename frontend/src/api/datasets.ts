import { apiRequest } from './client';
import type { DatasetDetail, DatasetListResponse, TableData } from './types';

export function listDatasets(signal?: AbortSignal): Promise<DatasetListResponse> {
  return apiRequest<DatasetListResponse>('/api/v1/datasets', { signal });
}

export function uploadDataset(file: File, signal?: AbortSignal): Promise<DatasetDetail> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  return apiRequest<DatasetDetail>('/api/v1/datasets', {
    method: 'POST',
    body: formData,
    signal,
  });
}

export function fetchDataset(datasetId: string, signal?: AbortSignal): Promise<DatasetDetail> {
  return apiRequest<DatasetDetail>(`/api/v1/datasets/${encodeURIComponent(datasetId)}`, {
    signal,
  });
}

export function deleteDataset(datasetId: string, signal?: AbortSignal): Promise<void> {
  return apiRequest<void>(`/api/v1/datasets/${encodeURIComponent(datasetId)}`, {
    method: 'DELETE',
    signal,
  });
}

/** Bounded first-rows preview (`GET /datasets/{id}/sample`, limit 1–20). */
export function fetchDatasetSample(
  datasetId: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<TableData> {
  return apiRequest<TableData>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/sample?limit=${limit}`,
    { signal },
  );
}

export const datasetsApi = {
  list: listDatasets,
  upload: uploadDataset,
  get: fetchDataset,
  delete: deleteDataset,
  sample: fetchDatasetSample,
};
