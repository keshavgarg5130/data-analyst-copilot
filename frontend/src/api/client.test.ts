import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError, apiRequest } from './client';

describe('apiRequest', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes backend error envelopes into ApiClientError', async () => {
    const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'SERVICE_UNREADY',
            message: 'Database health check failed.',
            details: { database: 'error' },
          },
          request_id: 'req_abc123',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/api/v1/health')).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'SERVICE_UNREADY',
      message: 'Database health check failed.',
      statusCode: 503,
      requestId: 'req_abc123',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws NETWORK_ERROR when fetch rejects', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    try {
      await apiRequest('/api/v1/health');
      expect.unreachable('Expected apiRequest to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiClientError);
      expect((error as ApiClientError).code).toBe('NETWORK_ERROR');
    }
  });
});
