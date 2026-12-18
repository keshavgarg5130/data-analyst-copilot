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

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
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
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(options.body);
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

function parseXhrError(xhr: XMLHttpRequest): ApiClientError {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(xhr.responseText);
  } catch {
    parsed = null;
  }
  if (isErrorEnvelope(parsed)) {
    return new ApiClientError({
      code: parsed.error.code,
      message: parsed.error.message,
      statusCode: xhr.status,
      requestId: parsed.request_id,
      details: parsed.error.details,
    });
  }
  return new ApiClientError({
    code: 'HTTP_ERROR',
    message: `Backend returned HTTP ${xhr.status}.`,
    statusCode: xhr.status,
  });
}

/**
 * Upload one file as multipart/form-data with progress reporting.
 * Uses XMLHttpRequest because fetch does not expose upload progress.
 */
export function uploadFileWithProgress<T>(
  path: string,
  file: File,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<T> {
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onProgress) {
        options.onProgress(event.total > 0 ? event.loaded / event.total : 0);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T);
        } catch {
          reject(
            new ApiClientError({
              code: 'INVALID_RESPONSE',
              message: 'Backend returned an unreadable response.',
              statusCode: xhr.status,
            }),
          );
        }
        return;
      }
      reject(parseXhrError(xhr));
    };
    xhr.onerror = () =>
      reject(
        new ApiClientError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the backend API server.',
          statusCode: 0,
        }),
      );
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
    options.signal?.addEventListener('abort', () => xhr.abort());
    const form = new FormData();
    form.append('file', file, file.name);
    xhr.send(form);
  });
}

/** Normalize any thrown value into a displayable error shape. */
export function toErrorShape(err: unknown): { code: string; message: string; statusCode: number } {
  if (err instanceof ApiClientError) {
    return { code: err.code, message: err.message, statusCode: err.statusCode };
  }
  return { code: 'UNKNOWN_ERROR', message: 'An unexpected error occurred.', statusCode: 0 };
}
