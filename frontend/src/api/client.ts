import type { ApiErrorEnvelope } from './types';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly requestId?: string;
  public readonly details?: Record<string, unknown> | null;

  constructor(params: {
    code: string;
    message: string;
    statusCode: number;
    requestId?: string;
    details?: Record<string, unknown> | null;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return DEFAULT_API_BASE_URL;
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.error !== 'object' || candidate.error === null) {
    return false;
  }
  const err = candidate.error as Record<string, unknown>;
  return typeof err.code === 'string' && typeof err.message === 'string';
}

function isFormDataBody(value: unknown): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    signal?: AbortSignal;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  let requestBody: BodyInit | undefined;
  if (options.body !== undefined) {
    if (isFormDataBody(options.body)) {
      requestBody = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(options.body);
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: requestBody,
      signal: options.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError({
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the backend API server.',
      statusCode: 0,
    });
  }

  if (!response.ok) {
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }

    if (isErrorEnvelope(parsed)) {
      throw new ApiClientError({
        code: parsed.error.code,
        message: parsed.error.message,
        statusCode: response.status,
        requestId: parsed.request_id,
        details: parsed.error.details,
      });
    }

    throw new ApiClientError({
      code: 'HTTP_ERROR',
      message: `Backend returned HTTP ${response.status}.`,
      statusCode: response.status,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
