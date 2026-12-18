import { Check, Pin, Sparkles, User } from 'lucide-react';
import { useState } from 'react';

import type { ChatMessage } from '../../api/types';
import type { ChartSpec } from '../../api/workspaceTypes';
import { ChartCard } from '../../components/charts/ChartCard';
import { Markdown } from '../../components/ui/Markdown';
import { formatDateTime } from '../../utils/format';
import { chartSpecFromMessage } from '../charts/copilotChartSpec';
import { ResultTable } from './ResultTable';
import { ToolActivity } from './ToolActivity';

interface ChatMessageItemProps {
  message: ChatMessage;
  onUseSql?: (sql: string) => void;
  /** When set, charts that can be reproduced from their tool call get a pin action. */
  onPinChart?: (datasetId: string, spec: ChartSpec) => void;
}

function PinChartAction({
  message,
  onPinChart,
}: {
  message: ChatMessage;
  onPinChart: (datasetId: string, spec: ChartSpec) => void;
}) {
  const [pinned, setPinned] = useState(false);
  const source = chartSpecFromMessage(message);
  if (!source) return null;
  return (
    <button
      type="button"
      disabled={pinned}
      onClick={() => {
        onPinChart(source.datasetId, source.spec);
        setPinned(true);
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-default disabled:border-emerald-500/30 disabled:text-emerald-300 disabled:hover:bg-transparent"
    >
      {pinned ? <Check className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
      {pinned ? 'Pinned to Charts & Analytics' : 'Pin to Charts & Analytics'}
    </button>
  );
}

function renderNotes(title: string, notes?: string[] | null) {
  if (!notes || notes.length === 0) {
    return null;
  }
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
        {title}
      </p>
      <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-400">
        {notes.map((note, index) => (
          <li key={`${title}-${index}`}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

export function ChatMessageItem({ message, onUseSql, onPinChart }: ChatMessageItemProps) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <article aria-label="Your message" className="flex justify-end gap-2.5">
        <div className="max-w-[88%] space-y-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-50">
          <div className="flex items-center justify-between gap-3 text-[11px] text-indigo-200/80">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <User className="h-3.5 w-3.5" />
              You
            </span>
            <time dateTime={message.created_at}>{formatDateTime(message.created_at)}</time>
          </div>
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">{message.content}</p>
        </div>
      </article>
    );
  }

  return (
    <article aria-label="Copilot message" className="flex gap-2.5">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
        <Sparkles className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1 space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3.5 text-xs text-slate-200">
        <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400">
          <span className="font-medium text-slate-300">Copilot</span>
          <time dateTime={message.created_at}>{formatDateTime(message.created_at)}</time>
        </div>

        <Markdown content={message.content} onRunSql={onUseSql} />

        <ToolActivity
          toolCalls={message.tool_calls}
          toolResults={message.tool_results}
          onUseSql={onUseSql}
        />

        {message.table_data ? <ResultTable table={message.table_data} /> : null}

        {message.chart_data ? (
          <div className="space-y-2">
            <ChartCard
              title={message.chart_data.title ?? 'Analysis chart'}
              chartData={message.chart_data}
            />
            {onPinChart ? <PinChartAction message={message} onPinChart={onPinChart} /> : null}
          </div>
        ) : null}

        {renderNotes('Assumptions', message.assumptions)}
        {renderNotes('Limitations', message.limitations)}
      </div>
    </article>
  );
}
