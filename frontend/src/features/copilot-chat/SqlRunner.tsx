import type { FormEvent } from 'react';
import { Code2, Loader2, Play } from 'lucide-react';

import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { datasetRelationName } from '../../utils/dataset';
import { formatNumber } from '../../utils/format';
import type { SqlRunState } from './useCopilotSessions';
import { ResultTable } from './ResultTable';

export interface SqlDatasetOption {
  id: string;
  label: string;
}

interface SqlRunnerProps {
  sessionId: string | null;
  datasets: SqlDatasetOption[];
  selectedDatasetId: string | null;
  onSelectDataset: (datasetId: string | null) => void;
  sql: string;
  onSqlChange: (sql: string) => void;
  sqlState: SqlRunState;
  onRun: (sql: string, datasetId?: string) => Promise<boolean>;
}

export function SqlRunner({
  sessionId,
  datasets,
  selectedDatasetId,
  onSelectDataset,
  sql,
  onSqlChange,
  sqlState,
  onRun,
}: SqlRunnerProps) {
  const isRunning = sqlState.status === 'loading';
  const selectedDataset = datasets.find((dataset) => dataset.id === selectedDatasetId) ?? null;
  const relationName = selectedDataset ? datasetRelationName(selectedDataset.id) : null;
  const canRun = Boolean(sessionId) && Boolean(selectedDataset) && sql.trim().length > 0 && !isRunning;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRun) {
      return;
    }
    void onRun(sql.trim(), selectedDatasetId ?? undefined);
  };

  const handleUseTemplate = () => {
    if (!relationName) {
      return;
    }
    onSqlChange(`SELECT * FROM ${relationName} LIMIT 20`);
  };

  return (
    <Panel
      title="SQL Runner"
      subtitle="Inspect and re-run read-only DuckDB SQL"
      headerAction={<StatusBadge tone="accent">Read-only</StatusBadge>}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <label
            htmlFor="sql-runner-dataset"
            className="block text-[11px] font-medium uppercase tracking-wide text-slate-400"
          >
            SQL dataset
          </label>
          <select
            id="sql-runner-dataset"
            value={selectedDatasetId ?? ''}
            onChange={(event) => onSelectDataset(event.target.value || null)}
            disabled={isRunning || datasets.length === 0}
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          >
            {datasets.length === 0 ? (
              <option value="">No dataset attached</option>
            ) : (
              datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.label}
                </option>
              ))
            )}
          </select>
          {relationName ? (
            <p className="text-[11px] text-slate-500">
              Relation: <code className="font-mono text-slate-300">{relationName}</code>
            </p>
          ) : (
            <p className="text-[11px] text-slate-500">
              Attach a dataset to this session before running SQL.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="sql-runner-input"
              className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400"
            >
              <Code2 className="h-3.5 w-3.5 text-indigo-400" />
              Read-only SQL
            </label>
            <button
              type="button"
              onClick={handleUseTemplate}
              disabled={isRunning || !relationName}
              className="rounded-md border border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Use SELECT template
            </button>
          </div>
          <textarea
            id="sql-runner-input"
            value={sql}
            onChange={(event) => onSqlChange(event.target.value)}
            disabled={isRunning || !sessionId}
            rows={5}
            spellCheck={false}
            placeholder={
              relationName
                ? `SELECT * FROM ${relationName} LIMIT 20`
                : 'Select a session and dataset to write SQL'
            }
            className="w-full resize-y rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-indigo-500/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={!canRun}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {isRunning ? 'Running SQL...' : 'Run read-only SQL'}
        </button>
      </form>

      <div className="mt-4 space-y-3">
        {!sessionId ? (
          <p className="text-xs text-slate-400">
            Select or create a session to execute a direct read-only query.
          </p>
        ) : null}

        {sqlState.status === 'loading' ? (
          <p role="status" className="text-xs text-slate-400">
            Running read-only SQL...
          </p>
        ) : null}

        {sqlState.status === 'error' ? (
          <ErrorBanner
            title="SQL execution failed"
            code={sqlState.error.code}
            message={sqlState.error.message}
          />
        ) : null}

        {sqlState.status === 'success' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                Returned {formatNumber(sqlState.data.row_count)} row
                {sqlState.data.row_count === 1 ? '' : 's'} in{' '}
                {formatNumber(sqlState.data.duration_ms)} ms
              </span>
              {sqlState.data.truncated ? <StatusBadge tone="warning">Truncated</StatusBadge> : null}
            </div>
            <ResultTable
              table={{
                dataset_id: sqlState.data.dataset_id,
                columns: sqlState.data.columns,
                rows: sqlState.data.rows,
                row_count: sqlState.data.row_count,
                truncated: sqlState.data.truncated,
              }}
            />
            {sqlState.data.assumptions.length > 0 ? (
              <div>
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Assumptions
                </p>
                <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-400">
                  {sqlState.data.assumptions.map((assumption, index) => (
                    <li key={`${assumption}-${index}`}>{assumption}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
