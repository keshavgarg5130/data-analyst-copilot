import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';

import type { DatasetSummary } from '../../api/types';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatBytes, formatDateTime, formatNumber } from '../../utils/format';
import { DatasetProfileView } from './DatasetProfileView';
import { useDatasets } from './useDatasets';

export function DatasetSection() {
  const {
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
  } = useDatasets();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isUploading = uploadState.status === 'uploading';

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    clearUploadState();
    if (file && !file.name.toLowerCase().endsWith('.csv')) {
      setFormError('Only CSV files are supported.');
      return;
    }
    setFormError(null);
  };

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile || formError) {
      return;
    }
    const success = await uploadFile(selectedFile);
    if (success) {
      setSelectedFile(null);
      setConfirmingDeleteId(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSelectDataset = (dataset: DatasetSummary) => {
    setConfirmingDeleteId(null);
    selectDataset(dataset.id);
  };

  const handleConfirmDelete = async (datasetId: string) => {
    setConfirmingDeleteId(null);
    await deleteDataset(datasetId);
  };

  const headerBadge =
    listState.status === 'success' ? (
      <StatusBadge tone="accent">
        {formatNumber(listState.data.total)} dataset
        {listState.data.total === 1 ? '' : 's'}
      </StatusBadge>
    ) : (
      <StatusBadge tone="neutral">CSV · Profiling</StatusBadge>
    );

  return (
    <Panel
      title="Datasets"
      subtitle="Upload CSV tables for schema profiling, persistent metadata, and DuckDB indexing"
      headerAction={headerBadge}
    >
      <div className="space-y-5">
        <form
          onSubmit={handleUpload}
          className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-950/60 p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="dataset-file-input"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                CSV file
              </label>
              <input
                ref={fileInputRef}
                id="dataset-file-input"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                disabled={isUploading}
                className="block w-full cursor-pointer rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs text-slate-300 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-indigo-500/20 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-indigo-200 hover:border-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                CSV only. Uploads are size-checked, opened read-only, profiled with Pandas, and
                stored under a server-generated filename.
              </p>
            </div>
            <button
              type="submit"
              disabled={!selectedFile || isUploading || Boolean(formError)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-3.5 py-2 text-xs font-medium text-indigo-100 transition hover:bg-indigo-500/30 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-500"
            >
              {isUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {isUploading ? 'Uploading…' : 'Upload CSV'}
            </button>
          </div>

          {formError ? (
            <p role="alert" className="text-xs text-rose-300">
              {formError}
            </p>
          ) : null}

          {uploadState.status === 'uploading' ? (
            <p role="status" aria-live="polite" className="text-xs text-indigo-200">
              Uploading and profiling {selectedFile?.name ?? 'file'}…
            </p>
          ) : null}

          {uploadState.status === 'success' && uploadState.message ? (
            <p
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {uploadState.message}
            </p>
          ) : null}

          {uploadState.status === 'error' && uploadState.error ? (
            <ErrorBanner
              title="Upload failed"
              code={uploadState.error.code}
              message={uploadState.error.message}
            />
          ) : null}
        </form>

        {deleteError ? (
          <ErrorBanner
            title="Delete failed"
            code={deleteError.code}
            message={deleteError.message}
          />
        ) : null}

        {listState.status === 'loading' ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/50 px-4 py-5 text-xs text-slate-400"
          >
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading datasets…
          </div>
        ) : null}

        {listState.status === 'error' ? (
          <ErrorBanner
            title="Failed to load datasets"
            code={listState.error.code}
            message={listState.error.message}
            onRetry={refreshList}
          />
        ) : null}

        {listState.status === 'success' && listState.data.items.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-5 w-5" />}
            title="No datasets uploaded yet"
            description="Choose a CSV file above to validate it, store it safely, and compute a schema profile with row counts, missing values, and summary statistics."
          />
        ) : null}

        {listState.status === 'success' && listState.data.items.length > 0 ? (
          <ul className="space-y-2" aria-label="Uploaded datasets">
            {listState.data.items.map((dataset) => {
              const isSelected = selectedDatasetId === dataset.id;
              const isDeleting = deletingDatasetId === dataset.id;
              const isConfirming = confirmingDeleteId === dataset.id;
              return (
                <li
                  key={dataset.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                    isSelected
                      ? 'border-indigo-500/40 bg-indigo-500/10'
                      : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectDataset(dataset)}
                    aria-label={`View profile for ${dataset.filename}`}
                    aria-pressed={isSelected}
                    className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-1.5 py-1.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-100">
                        {dataset.filename}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                        <span>{formatNumber(dataset.row_count)} rows</span>
                        <span>{formatNumber(dataset.column_count)} columns</span>
                        <span>{formatBytes(dataset.file_size)}</span>
                        <span>Uploaded {formatDateTime(dataset.created_at)}</span>
                      </span>
                    </span>
                    {isSelected ? (
                      <StatusBadge tone="accent">
                        <Database className="h-3 w-3" />
                        Selected
                      </StatusBadge>
                    ) : null}
                  </button>

                  <div className="flex items-center gap-1.5 pr-1">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(dataset.id)}
                          aria-label={`Confirm delete ${dataset.filename}`}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/20 px-2.5 py-1.5 text-xs font-medium text-rose-100 transition hover:bg-rose-500/30"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDeleteId(null)}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteId(dataset.id)}
                        disabled={isDeleting}
                        aria-label={`Delete ${dataset.filename}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="rounded-xl border border-slate-800/90 bg-slate-950/40 p-4">
          {detailState.status === 'idle' ? (
            <p className="text-xs text-slate-400">
              Select a dataset to inspect its schema and profile.
            </p>
          ) : null}

          {detailState.status === 'loading' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 text-xs text-slate-400"
            >
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading dataset profile…
            </div>
          ) : null}

          {detailState.status === 'error' ? (
            <ErrorBanner
              title="Failed to load dataset profile"
              code={detailState.error.code}
              message={detailState.error.message}
              onRetry={refreshDetail}
            />
          ) : null}

          {detailState.status === 'success' ? (
            <DatasetProfileView dataset={detailState.data} />
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
