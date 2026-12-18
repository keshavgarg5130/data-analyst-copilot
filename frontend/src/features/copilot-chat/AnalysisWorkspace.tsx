import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Database, Download, Loader2, MessageSquareCode, Send, Sparkles } from 'lucide-react';

import type { ApiClientErrorShape } from '../../api/types';
import type { ChartSpec } from '../../api/workspaceTypes';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useDatasets } from '../datasets/useDatasets';
import { datasetRelationName, shortIdentifier } from '../../utils/dataset';
import { downloadText, slugify } from '../../utils/format';
import { ChatMessageItem } from './ChatMessageItem';
import { buildSessionReport } from './exportReport';
import { SessionSidebar } from './SessionSidebar';
import { SqlRunner } from './SqlRunner';
import { useCopilotSessions } from './useCopilotSessions';

const STARTER_PROMPTS = [
  'Summarize the data and give me the key business insights.',
  'Which region generated the highest revenue?',
  'Show monthly sales trends.',
  'Which products are underperforming?',
  'What are the top five customers?',
  'Generate SQL for this analysis.',
  'Detect anomalies in the dataset and explain why they were flagged.',
];

function describeSendError(error: ApiClientErrorShape): string {
  if (error.code === 'AI_PROVIDER_NOT_CONFIGURED') {
    return 'Gemini is not configured on the backend. Set GEMINI_API_KEY in the backend environment, restart the API, and try again.';
  }
  if (error.code === 'AI_RATE_LIMITED' || error.statusCode === 429) {
    return `${error.message} Wait a moment before trying again.`;
  }
  return error.message;
}

interface AnalysisWorkspaceProps {
  /**
   * Datasets to attach to newly created sessions (the workspace selection). When omitted or
   * empty, the original behavior applies: attach the only dataset if exactly one exists.
   */
  defaultDatasetIds?: string[];
  /** Pin a reproducible Copilot chart to the Charts & Analytics dashboard. */
  onPinChart?: (datasetId: string, spec: ChartSpec) => void;
}

export function AnalysisWorkspace({
  defaultDatasetIds: preferredDatasetIds = [],
  onPinChart,
}: AnalysisWorkspaceProps = {}) {
  const datasets = useDatasets();
  const sessions = useCopilotSessions();

  const [input, setInput] = useState('');
  const [sqlText, setSqlText] = useState('');
  const [sqlDatasetId, setSqlDatasetId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedSessionIdRef = useRef<string | null>(sessions.selectedSessionId);

  useEffect(() => {
    selectedSessionIdRef.current = sessions.selectedSessionId;
  }, [sessions.selectedSessionId]);

  useEffect(() => {
    setInput('');
    setSqlText('');
    setSqlDatasetId(null);
  }, [sessions.selectedSessionId]);

  const datasetSummaries = useMemo(
    () => (datasets.listState.status === 'success' ? datasets.listState.data.items : []),
    [datasets.listState],
  );

  const detail =
    sessions.sessionDetailState.status === 'success' ? sessions.sessionDetailState.data : null;
  const sessionDatasetIdsKey = detail ? detail.dataset_ids.join('|') : '';
  const sessionDatasetIdSet = useMemo(
    () => new Set(sessionDatasetIdsKey ? sessionDatasetIdsKey.split('|') : []),
    [sessionDatasetIdsKey],
  );

  const contextOptions = useMemo(() => {
    const knownIds = new Set(datasetSummaries.map((dataset) => dataset.id));
    const missing = (sessionDatasetIdsKey ? sessionDatasetIdsKey.split('|') : [])
      .filter((id) => !knownIds.has(id))
      .map((id) => ({ id, label: `Unavailable dataset ${shortIdentifier(id)}` }));
    return [
      ...datasetSummaries.map((dataset) => ({ id: dataset.id, label: dataset.filename })),
      ...missing,
    ];
  }, [datasetSummaries, sessionDatasetIdsKey]);

  const sessionDatasetOptions = useMemo(
    () => contextOptions.filter((option) => sessionDatasetIdSet.has(option.id)),
    [contextOptions, sessionDatasetIdSet],
  );

  const effectiveSqlDatasetId = useMemo(() => {
    if (sqlDatasetId && sessionDatasetIdSet.has(sqlDatasetId)) {
      return sqlDatasetId;
    }
    return sessionDatasetOptions[0]?.id ?? null;
  }, [sqlDatasetId, sessionDatasetIdSet, sessionDatasetOptions]);

  const messages = detail?.messages ?? [];
  const hasContext = sessionDatasetIdSet.size > 0;
  const composerDisabled =
    !sessions.selectedSessionId ||
    sessions.sessionDetailState.status !== 'success' ||
    sessions.sending;
  const canSend = !composerDisabled && hasContext && input.trim().length > 0;
  const headerBadge = sessions.sending ? (
    <StatusBadge tone="accent">Analyzing</StatusBadge>
  ) : detail ? (
    <StatusBadge tone="neutral">
      {messages.length} message{messages.length === 1 ? '' : 's'}
    </StatusBadge>
  ) : (
    <StatusBadge tone="neutral">No session</StatusBadge>
  );

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ block: 'end' });
    }
  }, [messages.length, sessions.sending, sessions.selectedSessionId]);

  const sendQuestion = useCallback(
    async (question: string) => {
      const sessionIdAtSend = sessions.selectedSessionId;
      const succeeded = await sessions.sendMessage(question);
      if (succeeded && selectedSessionIdRef.current === sessionIdAtSend) {
        setInput('');
      }
    },
    [sessions],
  );

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = input.trim();
    if (!question || !canSend) {
      return;
    }
    await sendQuestion(question);
  };

  const handleRetrySend = () => {
    const question = input.trim();
    if (!question || composerDisabled || !hasContext) {
      return;
    }
    void sendQuestion(question);
  };

  const handleToggleDataset = async (datasetId: string, checked: boolean) => {
    if (!detail || sessions.updatingSession) {
      return;
    }
    const next = checked
      ? Array.from(new Set([...detail.dataset_ids, datasetId]))
      : detail.dataset_ids.filter((id) => id !== datasetId);
    await sessions.updateSessionContext(next);
  };

  // The workspace selection differs from this session's context (order-insensitive).
  const workspaceSelectionDiffers =
    detail !== null &&
    preferredDatasetIds.length > 0 &&
    (preferredDatasetIds.length !== detail.dataset_ids.length ||
      preferredDatasetIds.some((id) => !detail.dataset_ids.includes(id)));

  const exportReport = () => {
    if (!detail) return;
    const names = new Map(contextOptions.map((option) => [option.id, option.label] as const));
    downloadText(`${slugify(detail.title) || 'analysis'}-report.md`, buildSessionReport(detail, names), 'text/markdown');
  };

  const applyWorkspaceSelection = async () => {
    if (!detail || sessions.updatingSession) {
      return;
    }
    // PATCHes the session context in place, so the conversation history is kept.
    await sessions.updateSessionContext(preferredDatasetIds);
  };

  const handleUseSql = useCallback(
    (sql: string, datasetId?: string) => {
      setSqlText(sql);
      let resolvedDatasetId = datasetId;
      if (!resolvedDatasetId) {
        for (const option of sessionDatasetOptions) {
          if (sql.includes(datasetRelationName(option.id))) {
            resolvedDatasetId = option.id;
            break;
          }
        }
      }
      if (resolvedDatasetId && sessionDatasetIdSet.has(resolvedDatasetId)) {
        setSqlDatasetId(resolvedDatasetId);
      }
    },
    [sessionDatasetIdSet, sessionDatasetOptions],
  );

  const handleCreateSession = async (title: string): Promise<boolean> => {
    const firstDataset = datasetSummaries[0];
    const knownIds = new Set(datasetSummaries.map((dataset) => dataset.id));
    const preferred = preferredDatasetIds.filter((id) => knownIds.has(id));
    const defaultDatasetIds =
      preferred.length > 0
        ? preferred
        : datasetSummaries.length === 1 && firstDataset
          ? [firstDataset.id]
          : [];
    const created = await sessions.createSession(title, defaultDatasetIds);
    return created !== null;
  };

  const renderConversation = () => {
    if (!sessions.selectedSessionId) {
      if (sessions.sessionsState.status === 'loading') {
        return (
          <div role="status" className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading sessions...
          </div>
        );
      }
      return (
        <EmptyState
          icon={<MessageSquareCode className="h-5 w-5" />}
          title={
            sessions.sessionsState.status === 'error'
              ? 'Sessions unavailable'
              : 'Start a new analysis session'
          }
          description={
            sessions.sessionsState.status === 'error'
              ? 'Use the Sessions panel to retry loading your saved analysis threads.'
              : 'Create a session, attach one or more datasets, and ask a question in natural language. Copilot can use validated tools, tables, charts, and read-only SQL.'
          }
        />
      );
    }

    if (sessions.sessionDetailState.status === 'loading') {
      return (
        <div role="status" className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Loading conversation...
        </div>
      );
    }

    if (sessions.sessionDetailState.status === 'error') {
      return (
        <ErrorBanner
          title="Unable to load conversation"
          code={sessions.sessionDetailState.error.code}
          message={sessions.sessionDetailState.error.message}
          onRetry={sessions.refreshDetail}
        />
      );
    }

    if (!detail) {
      return (
        <div role="status" className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Loading conversation...
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {messages.length === 0 && !sessions.sending ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 px-4 py-5 text-center">
              <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-300">
                <Sparkles className="h-4 w-4" />
              </div>
              <p className="text-sm font-semibold text-slate-200">Ask your data a question</p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                Copilot inspects the attached dataset schema, chooses validated analytical tools,
                and can return tables, charts, assumptions, and inspectable read-only SQL.
              </p>
            </div>
            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Starter questions
              </p>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={!hasContext || sessions.sending}
                    onClick={() => setInput(prompt)}
                    className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-left text-[11px] text-slate-300 transition hover:border-indigo-500/40 hover:text-indigo-200 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              {!hasContext ? (
                <p className="mt-2 text-[11px] text-amber-200">
                  Attach at least one dataset in the session context above to enable questions.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {messages.map((message) => (
          <ChatMessageItem
            key={message.id}
            message={message}
            onUseSql={handleUseSql}
            onPinChart={onPinChart}
          />
        ))}

        {sessions.sending && sessions.pendingContent ? (
          <ChatMessageItem
            message={{
              id: 'pending-user-message',
              session_id: detail.id,
              role: 'user',
              content: sessions.pendingContent,
              created_at: new Date().toISOString(),
            }}
          />
        ) : null}

        {sessions.sending ? (
          <div role="status" className="flex gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            </div>
            <div className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-xs text-slate-300">
              Copilot is analyzing your data...
              <p className="mt-1 text-[11px] text-slate-500">
                It may inspect schema/profile tools and run validated, read-only DuckDB SQL.
              </p>
            </div>
          </div>
        ) : null}

        <div ref={messagesEndRef} />
      </div>
    );
  };

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel
        title="Copilot Analysis Workspace"
        subtitle="Ask natural-language questions and inspect validated DuckDB SQL"
        headerAction={headerBadge}
        className="min-w-0"
      >
        <div className="space-y-4">
          {detail ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wide text-slate-500">
                    Current session
                  </p>
                  <p className="truncate text-sm font-semibold text-slate-100">
                    {detail.title}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={exportReport}
                    disabled={detail.messages.length === 0}
                    title="Download this conversation as a Markdown report"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export report
                  </button>
                  {sessions.updatingSession ? (
                    <span role="status" className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Saving...
                    </span>
                  ) : null}
                  <StatusBadge tone={hasContext ? 'success' : 'warning'}>
                    {detail.dataset_ids.length} dataset
                    {detail.dataset_ids.length === 1 ? '' : 's'} attached
                  </StatusBadge>
                </div>
              </div>

              <div className="mt-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <Database className="h-3.5 w-3.5 text-indigo-400" />
                    Dataset context
                  </p>
                </div>
                {workspaceSelectionDiffers && detail ? (
                  <div
                    role="status"
                    className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
                  >
                    <span>
                      This session analyzes {detail.dataset_ids.length} dataset
                      {detail.dataset_ids.length === 1 ? '' : 's'}, but {preferredDatasetIds.length}{' '}
                      {preferredDatasetIds.length === 1 ? 'is' : 'are'} selected in the workspace.
                    </span>
                    <button
                      type="button"
                      onClick={() => void applyWorkspaceSelection()}
                      disabled={sessions.updatingSession}
                      className="rounded-md border border-amber-400/40 px-2 py-0.5 text-[11px] font-medium text-amber-100 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Use workspace selection ({preferredDatasetIds.length})
                    </button>
                  </div>
                ) : null}
                {datasets.listState.status === 'loading' ? (
                  <p role="status" className="text-xs text-slate-400">
                    Loading datasets...
                  </p>
                ) : (
                  <div className="space-y-2">
                    {datasets.listState.status === 'error' ? (
                      <ErrorBanner
                        title="Unable to load datasets"
                        code={datasets.listState.error.code}
                        message={datasets.listState.error.message}
                        onRetry={datasets.refreshList}
                      />
                    ) : null}
                    {contextOptions.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        No datasets are available yet. Upload a CSV dataset in the Datasets view to
                        attach it to this session.
                      </p>
                    ) : (
                      <div
                        role="group"
                        aria-label="Session dataset context"
                        className="flex flex-wrap gap-2"
                      >
                        {contextOptions.map((option) => {
                          const checked = sessionDatasetIdSet.has(option.id);
                          return (
                            <label
                              key={option.id}
                              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                checked
                                  ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-100'
                                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={sessions.updatingSession}
                                onChange={(event) => {
                                  void handleToggleDataset(option.id, event.target.checked);
                                }}
                                className="h-3.5 w-3.5 accent-indigo-500"
                              />
                              <span className="max-w-[220px] truncate">{option.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                {sessions.updateSessionError ? (
                  <div className="mt-2">
                    <ErrorBanner
                      title="Unable to update dataset context"
                      code={sessions.updateSessionError.code}
                      message={sessions.updateSessionError.message}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-800 bg-slate-900/40">
            <div className="max-h-[460px] space-y-4 overflow-y-auto p-4">
              {renderConversation()}
            </div>
          </div>

          {sessions.sendError ? (
            <ErrorBanner
              title="Copilot request failed"
              code={sessions.sendError.code}
              message={describeSendError(sessions.sendError)}
              onRetry={
                input.trim().length > 0 && !composerDisabled && hasContext
                  ? handleRetrySend
                  : undefined
              }
            />
          ) : null}

          <form
            onSubmit={handleSend}
            className="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
          >
            <label htmlFor="copilot-question-input" className="sr-only">
              Ask a question about your datasets
            </label>
            <textarea
              id="copilot-question-input"
              rows={2}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={composerDisabled}
              maxLength={4000}
              placeholder={
                !sessions.selectedSessionId
                  ? 'Create or select a session to begin...'
                  : sessions.sessionDetailState.status !== 'success'
                    ? 'Loading session...'
                    : hasContext
                      ? 'Ask a question about your data...'
                      : 'Attach a dataset, then ask a question...'
              }
              className="w-full resize-y rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                {!sessions.selectedSessionId
                  ? 'Select or create a session to begin.'
                  : sessions.sessionDetailState.status !== 'success'
                    ? 'Loading session context...'
                    : !hasContext
                      ? 'Attach at least one dataset to ask questions.'
                      : 'Answers use only authorized datasets and read-only tools.'}
              </p>
              <button
                type="submit"
                disabled={!canSend}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                {sessions.sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {sessions.sending ? 'Analyzing...' : 'Ask Copilot'}
              </button>
            </div>
          </form>
        </div>
      </Panel>

      <div className="min-w-0 space-y-6">
        <SessionSidebar
          sessionsState={sessions.sessionsState}
          selectedSessionId={sessions.selectedSessionId}
          onSelectSession={sessions.selectSession}
          onRefreshSessions={sessions.refreshSessions}
          onCreateSession={handleCreateSession}
          creating={sessions.creating}
          createError={sessions.createError}
          deletingSessionId={sessions.deletingSessionId}
          deleteError={sessions.deleteError}
          onDeleteSession={sessions.deleteSession}
        />

        <SqlRunner
          sessionId={sessions.selectedSessionId}
          datasets={sessionDatasetOptions}
          selectedDatasetId={effectiveSqlDatasetId}
          onSelectDataset={setSqlDatasetId}
          sql={sqlText}
          onSqlChange={setSqlText}
          sqlState={sessions.sqlState}
          onRun={sessions.runSql}
        />
      </div>
    </div>
  );
}
