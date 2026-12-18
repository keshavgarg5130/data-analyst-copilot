import { AlertTriangle, Bot, Code2, Pin, Send, Star, Trash2, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { toErrorShape } from '../api/client';
import { askQuestion } from '../api/sessions';
import type { ChartRequest, ChartType } from '../api/types';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ChartCard } from '../features/charts/ChartCard';
import { DatasetSelector } from '../features/datasets/DatasetSelector';
import { useWorkspace, type ChatMessage } from '../features/workspace/WorkspaceContext';
import { useSystemInfo } from '../hooks/useSystemInfo';
import { formatCell, formatNumber } from '../utils/format';

const CHART_TYPES: ChartType[] = ['bar', 'line', 'pie', 'scatter', 'histogram'];

const AGGREGATIONS = ['sum', 'avg', 'count', 'min', 'max'] as const;
const GRAINS = ['day', 'week', 'month', 'quarter', 'year'] as const;

/** Narrow an untrusted AI chart spec before offering to pin it. */
export function asChartRequest(value: unknown): ChartRequest | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.chart_type !== 'string' || !CHART_TYPES.includes(v.chart_type as ChartType)) return null;
  if (typeof v.x_field !== 'string' || v.x_field.length === 0) return null;
  const spec: ChartRequest = {
    chart_type: v.chart_type as ChartType,
    x_field: v.x_field,
    y_field: typeof v.y_field === 'string' ? v.y_field : null,
  };
  if (AGGREGATIONS.includes(v.aggregation as (typeof AGGREGATIONS)[number])) {
    spec.aggregation = v.aggregation as ChartRequest['aggregation'];
  }
  if (GRAINS.includes(v.time_grain as (typeof GRAINS)[number])) {
    spec.time_grain = v.time_grain as ChartRequest['time_grain'];
  }
  if (typeof v.limit === 'number' && Number.isInteger(v.limit)) spec.limit = v.limit;
  if (typeof v.bins === 'number' && Number.isInteger(v.bins)) spec.bins = v.bins;
  if (typeof v.title === 'string') spec.title = v.title;
  return spec;
}

function suggestions(names: string[]): string[] {
  const [first, second] = names;
  if (!first) return [];
  const list = [
    `Summarize the key columns and data types in ${first}.`,
    `Which columns in ${first} have the most missing values?`,
    `What are the main trends over time in ${first}?`,
  ];
  if (second) list.unshift(`How do ${first} and ${second} relate? Which columns could join them?`);
  return list;
}

function ResultTable({ message }: { message: ChatMessage }) {
  if (!message.columns || !message.rows) return null;
  if (message.rows.length === 0) {
    return <p className="mt-3 text-xs text-slate-500">The query returned no rows.</p>;
  }
  return (
    <div className="mt-3">
      <div className="max-h-72 overflow-auto rounded-lg border border-slate-800">
        <table className="w-full text-left text-xs" aria-label="Query result">
          <thead className="sticky top-0 bg-slate-900 text-slate-400">
            <tr>
              {message.columns.map((c) => (
                <th key={c.name} scope="col" className="px-3 py-2 font-medium">{c.name}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 font-mono text-slate-300">
            {message.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className="px-3 py-1.5">{formatCell(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {formatNumber(message.rows.length)} row{message.rows.length === 1 ? '' : 's'}
        {message.truncated ? ' shown (result truncated)' : ''}
      </p>
    </div>
  );
}

interface MessageBubbleProps {
  message: ChatMessage;
  datasetName: (id: string) => string;
  onPin: (datasetId: string, spec: ChartRequest) => void;
}

function MessageBubble({ message, datasetName, onPin }: MessageBubbleProps) {
  const spec = asChartRequest(message.chartSpec);
  const chartDataset = typeof message.chartSpec?.dataset_id === 'string' ? message.chartSpec.dataset_id : null;
  const isUser = message.role === 'user';
  const Icon = isUser ? User : message.role === 'error' ? AlertTriangle : Bot;
  return (
    <li className="flex gap-3">
      <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${isUser ? 'bg-slate-800 text-slate-300' : message.role === 'error' ? 'bg-rose-500/15 text-rose-300' : 'bg-indigo-500/15 text-indigo-300'}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">
          {isUser ? 'You' : message.role === 'error' ? 'Error' : 'Copilot'}
          {message.datasetIds.length > 0 ? ` · ${message.datasetIds.map(datasetName).join(', ')}` : ''}
        </p>
        <p className={`mt-1 whitespace-pre-wrap text-sm leading-relaxed ${message.role === 'error' ? 'text-rose-200' : 'text-slate-200'}`}>
          {message.content}
          {message.errorCode ? <span className="ml-2 font-mono text-xs text-rose-400/80">[{message.errorCode}]</span> : null}
        </p>
        {message.sql ? (
          <details className="mt-2 rounded-lg border border-slate-800 bg-slate-950/60">
            <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
              <Code2 className="h-3.5 w-3.5" /> SQL used
            </summary>
            <pre className="overflow-x-auto px-3 pb-2 text-xs text-slate-300"><code>{message.sql}</code></pre>
          </details>
        ) : null}
        <ResultTable message={message} />
        {message.chart ? (
          <div className="mt-3">
            <ChartCard
              chart={message.chart}
              onPin={spec && chartDataset ? () => onPin(chartDataset, spec) : undefined}
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function CopilotPage() {
  const ws = useWorkspace();
  const system = useSystemInfo();
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [ws.messages.length, pending]);

  const aiEnabled = system.state.status === 'success' ? system.state.data.ai_enabled : null;
  const names = ws.selectedDatasets.map((d) => d.name);
  const datasetName = (id: string) => ws.datasetById.get(id)?.name ?? 'deleted dataset';
  const canAsk = ws.sessionId !== null && ws.selectedIds.length > 0 && !pending;

  const ask = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || !ws.sessionId || ws.selectedIds.length === 0) return;
    const ids = [...ws.selectedIds];
    ws.appendMessage({ role: 'user', content: trimmed, datasetIds: ids });
    setDraft('');
    setPending(true);
    try {
      // The server authorizes against its stored selection, so make sure it is current.
      if (!(await ws.whenSelectionSynced())) {
        ws.appendMessage({
          role: 'error',
          content: 'Your dataset selection could not be saved, so the question was not sent. Please try again.',
          datasetIds: ids,
          errorCode: 'SELECTION_NOT_SAVED',
        });
        return;
      }
      const result = await askQuestion(ws.sessionId, trimmed, ids);
      ws.appendMessage({
        role: 'assistant',
        content: result.answer,
        datasetIds: result.dataset_ids,
        sql: result.sql,
        columns: result.columns,
        rows: result.rows,
        truncated: result.truncated,
        chart: result.chart,
        chartSpec: result.chart_spec,
      });
    } catch (err: unknown) {
      const e = toErrorShape(err);
      const content =
        e.code === 'AI_PROVIDER_NOT_CONFIGURED'
          ? 'The AI provider is not configured on the backend (set GEMINI_API_KEY), so no answer was generated.'
          : e.message;
      ws.appendMessage({ role: 'error', content, datasetIds: ids, errorCode: e.code });
    } finally {
      setPending(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void ask(draft);
  };

  const pin = (datasetId: string, spec: ChartRequest) => {
    ws.pinChart(datasetId, spec);
    setPinned(spec.title ?? 'Chart');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Copilot"
        description="Ask questions across every dataset selected for analysis."
        actions={
          <>
            <DatasetSelector />
            <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => void ws.clearConversation()} disabled={ws.messages.length === 0 || pending}>
              Clear chat
            </Button>
          </>
        }
      />

      {aiEnabled === false ? (
        <div role="note" className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p>
            The AI provider ({system.state.status === 'success' ? system.state.data.llm_provider : 'gemini'}) is not configured on the backend.
            Set <code className="font-mono">GEMINI_API_KEY</code> in the backend environment to enable answers.
          </p>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Conversation" bodyClassName="flex flex-col">
          <div className="min-h-[320px] flex-1 overflow-y-auto p-5" aria-live="polite">
            {ws.messages.length === 0 && !pending ? (
              <EmptyState
                icon={<Bot className="h-5 w-5" />}
                title={ws.selectedIds.length ? 'Ask your first question' : 'Select datasets to begin'}
                description={
                  ws.selectedIds.length
                    ? `The Copilot will use ${names.length} selected dataset${names.length === 1 ? '' : 's'} as context.`
                    : 'Choose one or more datasets with the picker above. The selection is shared across all pages.'
                }
                action={ws.selectedIds.length ? undefined : <Link to="/datasets" className="text-sm text-indigo-300 hover:underline">Manage datasets →</Link>}
              />
            ) : (
              <ul className="space-y-5">
                {ws.messages.map((m) => (
                  <MessageBubble key={m.id} message={m} datasetName={datasetName} onPin={pin} />
                ))}
                {pending ? (
                  <li className="flex items-center gap-3 text-sm text-slate-400" role="status">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-300">
                      <Bot className="h-4 w-4 animate-pulse" />
                    </div>
                    Analyzing {names.length} dataset{names.length === 1 ? '' : 's'}…
                  </li>
                ) : null}
              </ul>
            )}
            {pinned ? (
              <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-emerald-300">
                <Pin className="h-3.5 w-3.5" /> Pinned to{' '}
                <Link to="/charts" className="underline">Charts & Analytics</Link>
              </p>
            ) : null}
            <div ref={endRef} />
          </div>

          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-800 p-3">
            <label htmlFor="copilot-question" className="sr-only">Ask a question about the selected datasets</label>
            <textarea
              id="copilot-question"
              rows={2}
              value={draft}
              maxLength={2000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(draft);
                }
              }}
              placeholder={ws.selectedIds.length ? 'Ask about your selected datasets…' : 'Select at least one dataset first'}
              disabled={ws.selectedIds.length === 0}
              className="min-h-[44px] flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Button type="submit" variant="primary" disabled={!canAsk || !draft.trim()} icon={<Send className="h-4 w-4" />}>
              Ask
            </Button>
          </form>
        </Panel>

        <div className="space-y-4">
          <Panel title="Analysis context" subtitle={`${ws.selectedIds.length} dataset${ws.selectedIds.length === 1 ? '' : 's'} selected`}>
            {ws.selectedDatasets.length === 0 ? (
              <p className="text-sm text-slate-500">No datasets selected.</p>
            ) : (
              <ul className="space-y-2" aria-label="Selected datasets">
                {ws.selectedDatasets.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate text-slate-200">{d.name}</span>
                      <span className="block text-xs text-slate-500">{formatNumber(d.row_count)} rows · {d.column_count} cols</span>
                    </span>
                    {ws.activeId === d.id ? (
                      <StatusBadge tone="warning">
                        <Star className="h-3 w-3 fill-current" />
                        Active
                      </StatusBadge>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => ws.setActive(d.id)}>Make active</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Suggested questions">
            {names.length === 0 ? (
              <p className="text-sm text-slate-500">Select datasets to see suggestions.</p>
            ) : (
              <ul className="space-y-2">
                {suggestions(names).map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      disabled={!canAsk}
                      onClick={() => void ask(q)}
                      className="w-full rounded-lg border border-slate-800 px-3 py-2 text-left text-sm text-slate-300 hover:border-slate-600 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
