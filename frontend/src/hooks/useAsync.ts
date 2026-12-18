import { useCallback, useEffect, useState } from 'react';

import { toErrorShape } from '../utils/errors';
import type { AsyncState } from '../api/types';

export interface UseAsyncResult<T> {
  state: AsyncState<T>;
  reload: () => void;
}

/**
 * Run an abortable async loader whenever `key` changes. Pass `key = null` to skip loading.
 */
export function useAsync<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  key: string | null,
): UseAsyncResult<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [token, setToken] = useState(0);
  const reload = useCallback(() => setToken((t) => t + 1), []);

  useEffect(() => {
    if (key === null) {
      return undefined;
    }
    const controller = new AbortController();
    setState({ status: 'loading' });
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'success', data });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', error: toErrorShape(err, 'The request failed.') });
      });
    return () => controller.abort();
    // Keyed by `key`/`token` (not `loader`) so inline loaders do not refetch every render.
  }, [key, token]);

  return { state, reload };
}
