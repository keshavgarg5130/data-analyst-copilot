import { useCallback, useEffect, useState } from 'react';

import { ApiClientError } from '../api/client';
import { fetchBackendHealth } from '../api/health';
import type { AsyncState, HealthResponse } from '../api/types';

export interface UseBackendHealthResult {
  state: AsyncState<HealthResponse>;
  refresh: () => void;
}

export function useBackendHealth(): UseBackendHealthResult {
  const [state, setState] = useState<AsyncState<HealthResponse>>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);

  const refresh = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    fetchBackendHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', data });
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        if (err instanceof ApiClientError) {
          setState({
            status: 'error',
            error: {
              code: err.code,
              message: err.message,
              statusCode: err.statusCode,
              requestId: err.requestId,
            },
          });
          return;
        }
        setState({
          status: 'error',
          error: {
            code: 'UNKNOWN_ERROR',
            message: 'Unexpected error while checking backend health.',
            statusCode: 0,
          },
        });
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  return { state, refresh };
}
