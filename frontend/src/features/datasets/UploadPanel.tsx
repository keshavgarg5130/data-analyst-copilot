import { CheckCircle2, FileUp, Loader2, RotateCcw, Upload, XCircle } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';

import type { DatasetDetail } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { formatBytes } from '../../utils/format';
import { useMultiUpload, type UploadItem } from './useMultiUpload';

interface UploadPanelProps {
  maxUploadMb: number | null;
  onUploaded: (datasets: DatasetDetail[]) => void;
}

function StatusIcon({ item }: { item: UploadItem }) {
  if (item.status === 'success') return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  if (item.status === 'error') return <XCircle className="h-4 w-4 text-rose-400" />;
  return <Loader2 className="h-4 w-4 animate-spin text-slate-400" />;
}

function UploadRow({ item, onRetry }: { item: UploadItem; onRetry: (id: string) => void }) {
  const pct = Math.round(item.progress * 100);
  return (
    <li className="flex items-center gap-3 px-4 py-2.5" data-testid="upload-item">
      <StatusIcon item={item} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="truncate text-slate-200">{item.file.name}</span>
          <span className="shrink-0 text-xs text-slate-500">{formatBytes(item.file.size)}</span>
        </div>
        {item.status === 'uploading' || item.status === 'queued' ? (
          <div
            role="progressbar"
            aria-label={`Upload progress for ${item.file.name}`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-800"
          >
            <div className="h-full bg-indigo-400 transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        ) : null}
        {item.status === 'success' && item.dataset ? (
          <p className="mt-0.5 text-xs text-emerald-300/90">
            Uploaded · {item.dataset.row_count.toLocaleString()} rows ·{' '}
            {item.dataset.column_count} columns
          </p>
        ) : null}
        {item.status === 'error' && item.error ? (
          <p className="mt-0.5 text-xs text-rose-300">
            {item.error.message} <span className="font-mono text-rose-400/80">[{item.error.code}]</span>
          </p>
        ) : null}
      </div>
      {item.status === 'error' ? (
        <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => onRetry(item.id)}>
          Retry
        </Button>
      ) : null}
    </li>
  );
}

/** Multi-file CSV upload via file picker or drag-and-drop, with per-file status. */
export function UploadPanel({ maxUploadMb, onUploaded }: UploadPanelProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { items, addFiles, retry, retryAllFailed, clearFinished } = useMultiUpload({
    maxUploadMb,
    onUploaded,
  });

  const succeeded = items.filter((i) => i.status === 'success');
  const failed = items.filter((i) => i.status === 'error');
  const inFlight = items.filter((i) => i.status === 'queued' || i.status === 'uploading');

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length) addFiles(files);
  };

  return (
    <Panel
      title="Upload datasets"
      subtitle={`CSV files${maxUploadMb ? ` up to ${maxUploadMb} MB each` : ''}. Select or drop several at once.`}
    >
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-testid="upload-dropzone"
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
          dragging ? 'border-indigo-400 bg-indigo-500/5' : 'border-slate-700 hover:border-slate-500'
        }`}
      >
        <FileUp className="h-6 w-6 text-slate-400" />
        <span className="mt-2 text-sm font-medium text-slate-200">
          Drop CSV files here or <span className="text-indigo-300">browse</span>
        </span>
        <span className="mt-1 text-xs text-slate-500">Each file is uploaded and validated separately.</span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          multiple
          aria-label="Choose CSV files"
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) addFiles(files);
            e.target.value = '';
          }}
        />
      </label>

      {items.length > 0 ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400" aria-live="polite">
            <span>
              {succeeded.length} uploaded · {failed.length} failed · {inFlight.length} in progress
            </span>
            <div className="flex gap-1">
              {failed.length > 1 ? (
                <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={retryAllFailed}>
                  Retry all failed
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => inputRef.current?.click()}>
                Add more
              </Button>
              <Button size="sm" variant="ghost" onClick={clearFinished} disabled={inFlight.length === items.length}>
                Clear finished
              </Button>
            </div>
          </div>
          {failed.length > 0 ? (
            <section aria-label="Failed uploads">
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-rose-300/80">Failed</h3>
              <ul className="divide-y divide-slate-800 rounded-lg border border-rose-500/20">
                {failed.map((item) => (
                  <UploadRow key={item.id} item={item} onRetry={retry} />
                ))}
              </ul>
            </section>
          ) : null}
          {inFlight.length > 0 ? (
            <section aria-label="Uploads in progress">
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">In progress</h3>
              <ul className="divide-y divide-slate-800 rounded-lg border border-slate-800">
                {inFlight.map((item) => (
                  <UploadRow key={item.id} item={item} onRetry={retry} />
                ))}
              </ul>
            </section>
          ) : null}
          {succeeded.length > 0 ? (
            <section aria-label="Successful uploads">
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-emerald-300/80">Uploaded</h3>
              <ul className="divide-y divide-slate-800 rounded-lg border border-slate-800">
                {succeeded.map((item) => (
                  <UploadRow key={item.id} item={item} onRetry={retry} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
