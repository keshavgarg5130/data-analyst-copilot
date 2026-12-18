import { apiRequest } from './client';
import type { AnalysisSession, Paginated, QueryResponse } from './types';

export interface DatasetSelectionPayload {
  dataset_ids: string[];
  active_dataset_id: string | null;
}

export function createSession(payload: DatasetSelectionPayload): Promise<AnalysisSession> {
  return apiRequest<AnalysisSession>('/api/v1/sessions', { method: 'POST', body: payload });
}

export function getSession(id: string, signal?: AbortSignal): Promise<AnalysisSession> {
  return apiRequest<AnalysisSession>(`/api/v1/sessions/${encodeURIComponent(id)}`, { signal });
}

export function listSessions(signal?: AbortSignal): Promise<Paginated<AnalysisSession>> {
  return apiRequest<Paginated<AnalysisSession>>('/api/v1/sessions?limit=10', { signal });
}

export function updateSessionDatasets(
  id: string,
  payload: DatasetSelectionPayload,
): Promise<AnalysisSession> {
  return apiRequest<AnalysisSession>(`/api/v1/sessions/${encodeURIComponent(id)}/datasets`, {
    method: 'PUT',
    body: payload,
  });
}

export function askQuestion(
  sessionId: string,
  question: string,
  datasetIds: string[],
  signal?: AbortSignal,
): Promise<QueryResponse> {
  return apiRequest<QueryResponse>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/queries`, {
    method: 'POST',
    body: { question, dataset_ids: datasetIds },
    signal,
  });
}
