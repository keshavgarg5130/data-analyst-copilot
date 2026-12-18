/** API helpers used by the multi-page workspace on top of the phase 3 endpoints. */
import { ApiClientError, apiRequest, getApiBaseUrl } from './client';
import type { ChartData, DatasetDetail, DatasetListResponse, DatasetSummary } from './types';
import type { AnalyzeResponse, AnomalyReport, ChartSpec } from './workspaceTypes';

const PAGE_SIZE = 100; // backend maximum for GET /datasets

/** Every dataset, following pagination. */
export async function listAllDatasets(signal?: AbortSignal): Promise<DatasetSummary[]> {
  const items: DatasetSummary[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await apiRequest<DatasetListResponse>(
      `/api/v1/datasets?limit=${PAGE_SIZE}&offset=${offset}`,
      { signal },
    );
    items.push(...page.items);
    if (page.items.length < PAGE_SIZE || items.length >= page.total) return items;
  }
}

/** Upload one CSV with progress callbacks (fetch cannot report upload progress). */
export function uploadDatasetWithProgress(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<DatasetDetail> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${getApiBaseUrl()}/api/v1/datasets`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onerror = () =>
      reject(new ApiClientError({ code: 'NETWORK_ERROR', message: 'Unable to reach the backend API server.', statusCode: 0 }));
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as DatasetDetail);
        return;
      }
      const envelope = body as { error?: { code?: string; message?: string; details?: Record<string, unknown> }; request_id?: string } | null;
      reject(
        new ApiClientError({
          code: envelope?.error?.code ?? `HTTP_${xhr.status}`,
          message: envelope?.error?.message ?? `Upload failed with status ${xhr.status}.`,
          statusCode: xhr.status,
          requestId: envelope?.request_id,
          details: envelope?.error?.details ?? null,
        }),
      );
    };
    const form = new FormData();
    form.append('file', file, file.name);
    xhr.send(form);
  });
}

function analyze<T>(datasetId: string, analysisType: string, parameters: object, signal?: AbortSignal): Promise<T> {
  return apiRequest<AnalyzeResponse<T>>(`/api/v1/datasets/${encodeURIComponent(datasetId)}/analyze`, {
    method: 'POST',
    body: { analysis_type: analysisType, parameters },
    signal,
  }).then((r) => r.result);
}

export function generateChart(datasetId: string, spec: ChartSpec, signal?: AbortSignal): Promise<ChartData> {
  return analyze<ChartData>(datasetId, 'chart', spec, signal);
}

export function detectOutliers(datasetId: string, columns: string[], signal?: AbortSignal): Promise<AnomalyReport> {
  return analyze<AnomalyReport>(datasetId, 'anomalies', { columns: columns.slice(0, 30), methods: ['iqr'], limit: 5 }, signal);
}
