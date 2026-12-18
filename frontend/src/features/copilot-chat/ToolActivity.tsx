import { AlertCircle, CheckCircle2, Code2 } from 'lucide-react';

import type { ChatToolCall, ChatToolResult } from '../../api/types';

interface ToolActivityProps {
  toolCalls?: ChatToolCall[] | null;
  toolResults?: ChatToolResult[] | null;
  onUseSql?: (sql: string) => void;
}

interface SqlCall {
  id: string;
  sql: string;
}

function extractSqlCalls(toolCalls?: ChatToolCall[] | null): SqlCall[] {
  if (!toolCalls || toolCalls.length === 0) {
    return [];
  }
  const calls: SqlCall[] = [];
  for (const call of toolCalls) {
    const sql = call.arguments?.sql;
    if (typeof sql === 'string' && sql.trim().length > 0) {
      calls.push({ id: call.id, sql });
    }
  }
  return calls;
}

export function ToolActivity({ toolCalls, toolResults, onUseSql }: ToolActivityProps) {
  const results = toolResults ?? [];
  const sqlCalls = extractSqlCalls(toolCalls);
  const failedCount = results.filter((result) => result.status !== 'success').length;
  if (results.length === 0 && sqlCalls.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      {results.length > 0 ? (
        <details className="group rounded-lg border border-slate-800 bg-slate-950/40">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-400 hover:text-slate-200">
            <span className="font-medium uppercase tracking-wide">
              Analysis steps · {results.length} tool call{results.length === 1 ? '' : 's'}
            </span>
            <span className="text-slate-500">
              {failedCount > 0 ? `${failedCount} retried · ` : ''}
              <span className="group-open:hidden">Show</span>
              <span className="hidden group-open:inline">Hide</span>
            </span>
          </summary>
          <ul aria-label="Tool activity" className="space-y-1.5 px-3 pb-3">
            {results.map((result, index) => {
              const isSuccess = result.status === 'success';
              return (
                <li
                  key={`${result.name}-${index}`}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    isSuccess
                      ? 'border-emerald-500/20 bg-emerald-500/5 text-slate-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-100'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {isSuccess ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium">
                        <span className="font-mono">{result.name}</span>
                        {result.error_code ? (
                          <span className="ml-2 font-mono text-[10px] text-rose-300">
                            [{result.error_code}]
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 break-words text-slate-400">
                        {result.error_message ?? result.summary}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}

      {sqlCalls.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            Generated SQL
          </p>
          {sqlCalls.map((call) => (
            <div
              key={call.id}
              className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-2.5 py-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  <Code2 className="h-3.5 w-3.5 text-indigo-400" />
                  Read-only SQL
                </span>
                {onUseSql ? (
                  <button
                    type="button"
                    onClick={() => onUseSql(call.sql)}
                    className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-1 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/20"
                  >
                    Edit in SQL runner
                  </button>
                ) : null}
              </div>
              <pre className="overflow-x-auto p-2.5 text-[11px] leading-relaxed text-slate-200">
                <code>{call.sql}</code>
              </pre>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
