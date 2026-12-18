import { useCallback, useRef, useState } from 'react';

import { toErrorShape } from '../../utils/errors';
import { uploadDatasetWithProgress } from '../../api/workspace';
import type { DatasetDetail } from '../../api/types';

export type UploadStatus = 'queued' | 'uploading' | 'success' | 'error';

export interface UploadItem {
  id: string;
  file: File;
  status: UploadStatus;
  progress: number;
  error?: { code: string; message: string };
  dataset?: DatasetDetail;
}

export const MAX_CONCURRENT_UPLOADS = 3;

let counter = 0;

/** Client-side pre-check; the backend remains the source of truth for validation. */
export function precheckFile(file: File, maxUploadMb: number | null): UploadItem['error'] {
  if (!file.name.toLowerCase().endsWith('.csv')) {
    return { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Only .csv files are supported.' };
  }
  if (maxUploadMb !== null && file.size > maxUploadMb * 1024 * 1024) {
    return { code: 'PAYLOAD_TOO_LARGE', message: `File exceeds the ${maxUploadMb} MB upload limit.` };
  }
  return undefined;
}

/**
 * Upload many files independently with bounded concurrency. Each file succeeds or fails on
 * its own, so one failure never discards other successful uploads; failed items can be retried.
 */
export function useMultiUpload(options: {
  maxUploadMb: number | null;
  onUploaded: (datasets: DatasetDetail[]) => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const itemsRef = useRef<UploadItem[]>([]);
  const active = useRef(0);
  const onUploadedRef = useRef(options.onUploaded);
  onUploadedRef.current = options.onUploaded;

  const update = useCallback((id: string, patch: Partial<UploadItem>) => {
    itemsRef.current = itemsRef.current.map((item) =>
      item.id === id ? { ...item, ...patch } : item,
    );
    setItems(itemsRef.current);
  }, []);

  const pump = useCallback(() => {
    while (active.current < MAX_CONCURRENT_UPLOADS) {
      const next = itemsRef.current.find((item) => item.status === 'queued');
      if (!next) return;
      active.current += 1;
      update(next.id, { status: 'uploading', progress: 0, error: undefined });
      uploadDatasetWithProgress(next.file, (fraction) => update(next.id, { progress: fraction }))
        .then((dataset) => {
          update(next.id, { status: 'success', progress: 1, dataset });
          onUploadedRef.current([dataset]);
        })
        .catch((err: unknown) => {
          const shape = toErrorShape(err, 'The request failed.');
          update(next.id, { status: 'error', error: { code: shape.code, message: shape.message } });
        })
        .finally(() => {
          active.current -= 1;
          pump();
        });
    }
  }, [update]);

  const addFiles = useCallback(
    (files: File[]) => {
      const added: UploadItem[] = files.map((file) => {
        const error = precheckFile(file, options.maxUploadMb);
        counter += 1;
        return { id: `upload-${counter}`, file, status: error ? 'error' : 'queued', progress: 0, error };
      });
      itemsRef.current = [...itemsRef.current, ...added];
      setItems(itemsRef.current);
      pump();
    },
    [options.maxUploadMb, pump],
  );

  const retry = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (!item || item.status !== 'error') return;
      const error = precheckFile(item.file, options.maxUploadMb);
      update(id, error ? { error } : { status: 'queued', error: undefined, progress: 0 });
      pump();
    },
    [options.maxUploadMb, pump, update],
  );

  const retryAllFailed = useCallback(() => {
    itemsRef.current.filter((i) => i.status === 'error').forEach((i) => retry(i.id));
  }, [retry]);

  const clearFinished = useCallback(() => {
    itemsRef.current = itemsRef.current.filter(
      (i) => i.status === 'queued' || i.status === 'uploading',
    );
    setItems(itemsRef.current);
  }, []);

  return { items, addFiles, retry, retryAllFailed, clearFinished };
}
