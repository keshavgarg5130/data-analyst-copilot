import { apiRequest } from './client';
import type { HealthResponse } from './types';

export function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/v1/health', { signal });
}
