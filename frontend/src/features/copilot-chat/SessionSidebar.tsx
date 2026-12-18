import { useState } from 'react';
import type { FormEvent } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';

import type { ApiClientErrorShape, AsyncState, SessionListResponse } from '../../api/types';
import { ErrorBanner } from '../../components/ui/ErrorBanner';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatDateTime } from '../../utils/format';

interface SessionSidebarProps {
  sessionsState: AsyncState<SessionListResponse>;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onRefreshSessions: () => void;
  onCreateSession: (title: string) => Promise<boolean>;
  creating: boolean;
  createError: ApiClientErrorShape | null;
  deletingSessionId: string | null;
  deleteError: ApiClientErrorShape | null;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

export function SessionSidebar({
  sessionsState,
  selectedSessionId,
  onSelectSession,
  onRefreshSessions,
  onCreateSession,
  creating,
  createError,
  deletingSessionId,
  deleteError,
  onDeleteSession,
}: SessionSidebarProps) {
  const [title, setTitle] = useState('');

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const created = await onCreateSession(title);
    if (created) {
      setTitle('');
    }
  };

  const totalSessions = sessionsState.status === 'success' ? sessionsState.data.total : null;

  return (
    <Panel
      title="Sessions"
      subtitle="Saved analysis threads"
      headerAction={
        totalSessions !== null ? (
          <StatusBadge tone="neutral">{totalSessions} total</StatusBadge>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <label htmlFor="new-session-title" className="sr-only">
            New session title
          </label>
          <input
            id="new-session-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={creating}
            maxLength={200}
            placeholder="Optional session title"
            className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            New
          </button>
        </form>

        {createError ? (
          <ErrorBanner
            title="Unable to create session"
            code={createError.code}
            message={createError.message}
          />
        ) : null}

        {deleteError ? (
          <ErrorBanner
            title="Unable to delete session"
            code={deleteError.code}
            message={deleteError.message}
          />
        ) : null}

        {sessionsState.status === 'loading' ? (
          <p role="status" className="text-xs text-slate-400">
            Loading sessions...
          </p>
        ) : sessionsState.status === 'error' ? (
          <ErrorBanner
            title="Unable to load sessions"
            code={sessionsState.error.code}
            message={sessionsState.error.message}
            onRetry={onRefreshSessions}
          />
        ) : sessionsState.data.items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 px-3 py-4 text-xs leading-relaxed text-slate-400">
            No sessions yet. Create one above to start a conversation.
          </p>
        ) : (
          <ul aria-label="Sessions" className="space-y-1.5">
            {sessionsState.data.items.map((session) => {
              const isSelected = session.id === selectedSessionId;
              const isDeleting = deletingSessionId === session.id;
              return (
                <li key={session.id} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    aria-current={isSelected ? 'page' : undefined}
                    className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-left transition ${
                      isSelected
                        ? 'border-indigo-500/40 bg-indigo-500/10'
                        : 'border-slate-800 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-900/70'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-slate-100">
                        {session.title}
                      </span>
                      {isSelected ? <StatusBadge tone="accent">Active</StatusBadge> : null}
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-400">
                      {session.message_count} message{session.message_count === 1 ? '' : 's'} ·{' '}
                      {session.dataset_ids.length} dataset
                      {session.dataset_ids.length === 1 ? '' : 's'}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      Updated {formatDateTime(session.updated_at)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete session ${session.title}`}
                    title="Delete session"
                    onClick={() => void onDeleteSession(session.id)}
                    disabled={deletingSessionId !== null || creating}
                    className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-800 px-2 text-slate-500 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Panel>
  );
}
