import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiClientError } from '../../api/client';
import { datasetsApi } from '../../api/datasets';
import type {
  ApiClientErrorShape,
  AsyncState,
  DatasetDetail,
  DatasetListResponse,
} from '../../api/types';

export interface UploadState {
  status: 'idle' | 'uploading' | 'success' | 'error';
  message?: string;
  error?: ApiClientErrorShape;
}

export type DatasetDetailState = { status: 'idle' } | AsyncState<DatasetDetail>;

export interface UseDatasetsResult {
  listState: AsyncState<DatasetListResponse>;
  refreshList: () => void;
  selectedDatasetId: string | null;
  detailState: DatasetDetailState;
  selectDataset: (datasetId: string) => void;
  refreshDetail: () => void;
  uploadState: UploadState;
  uploadFile: (file: File) => Promise<boolean>;
  clearUploadState: () => void;
  deletingDatasetId: string | null;
  deleteError: ApiClientErrorShape | null;
  deleteDataset: (datasetId: string) => Promise<void>;
}

function toErrorShape(error: unknown, fallbackMessage: string): ApiClientErrorShape {
  if (error instanceof ApiClientError) {
    return {
      code: error.code,
      message: error.message,
      statusCode: error.statusCode,
      requestId: error.requestId,
    };
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: fallbackMessage,
    statusCode: 0,
  };
}

export function useDatasets(): UseDatasetsResult {
  const [listState, setListState] = useState<AsyncState<DatasetListResponse>>({
    status: 'loading',
  });
  const [listReloadToken, setListReloadToken] = useState(0);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<DatasetDetailState>({ status: 'idle' });
  const [detailReloadToken, setDetailReloadToken] = useState(0);
  const pendingDetailRef = useRef<DatasetDetail | null>(null);

  const [uploadState, setUploadState] = useState<UploadState>({ status: 'idle' });
  const [deletingDatasetId, setDeletingDatasetId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<ApiClientErrorShape | null>(null);

  const refreshList = useCallback(() => {
    setListReloadToken((prev) => prev + 1);
  }, []);

  const refreshDetail = useCallback(() => {
    setDetailReloadToken((prev) => prev + 1);
  }, []);

  const clearUploadState = useCallback(() => {
    setUploadState({ status: 'idle' });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setListState({ status: 'loading' });

    datasetsApi
      .list(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setListState({ status: 'success', data });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setListState({
          status: 'error',
          error: toErrorShape(error, 'Unable to load datasets.'),
        });
      });

    return () => {
      controller.abort();
    };
  }, [listReloadToken]);

  useEffect(() => {
    if (!selectedDatasetId) {
      setDetailState({ status: 'idle' });
      return;
    }

    const preset = pendingDetailRef.current;
    if (preset && preset.id === selectedDatasetId) {
      pendingDetailRef.current = null;
      setDetailState({ status: 'success', data: preset });
      return;
    }

    const controller = new AbortController();
    setDetailState({ status: 'loading' });

    datasetsApi
      .get(selectedDatasetId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetailState({ status: 'success', data });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setDetailState({
          status: 'error',
          error: toErrorShape(error, 'Unable to load dataset profile.'),
        });
      });

    return () => {
      controller.abort();
    };
  }, [selectedDatasetId, detailReloadToken]);

  const selectDataset = useCallback((datasetId: string) => {
    setSelectedDatasetId(datasetId);
  }, []);

  const uploadFile = useCallback(async (file: File): Promise<boolean> => {
    setUploadState({ status: 'uploading', message: `Uploading ${file.name}...` });
    try {
      const detail = await datasetsApi.upload(file);
      pendingDetailRef.current = detail;
      setSelectedDatasetId(detail.id);
      setDetailState({ status: 'success', data: detail });
      setUploadState({
        status: 'success',
        message: `${detail.filename} uploaded and profiled successfully.`,
      });
      setListReloadToken((prev) => prev + 1);
      return true;
    } catch (error: unknown) {
      setUploadState({
        status: 'error',
        error: toErrorShape(error, 'Unable to upload dataset.'),
      });
      return false;
    }
  }, []);

  const deleteDataset = useCallback(
    async (datasetId: string): Promise<void> => {
      setDeletingDatasetId(datasetId);
      setDeleteError(null);
      try {
        await datasetsApi.delete(datasetId);
        if (selectedDatasetId === datasetId) {
          pendingDetailRef.current = null;
          setSelectedDatasetId(null);
          setDetailState({ status: 'idle' });
        }
        setListReloadToken((prev) => prev + 1);
      } catch (error: unknown) {
        setDeleteError(toErrorShape(error, 'Unable to delete dataset.'));
      } finally {
        setDeletingDatasetId(null);
      }
    },
    [selectedDatasetId],
  );

  return {
    listState,
    refreshList,
    selectedDatasetId,
    detailState,
    selectDataset,
    refreshDetail,
    uploadState,
    uploadFile,
    clearUploadState,
    deletingDatasetId,
    deleteError,
    deleteDataset,
  };
}
