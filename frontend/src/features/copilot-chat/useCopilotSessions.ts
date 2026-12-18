import { useCallback, useEffect, useRef, useState } from 'react';

import { sessionsApi } from '../../api/sessions';
import type {
  ApiClientErrorShape,
  AsyncState,
  SessionDetail,
  SessionListResponse,
  SessionSqlExecution,
  SessionSummary,
} from '../../api/types';
import { toErrorShape } from '../../utils/errors';

export type SessionDetailState = { status: 'idle' } | AsyncState<SessionDetail>;

export type SqlRunState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: SessionSqlExecution }
  | { status: 'error'; error: ApiClientErrorShape };

export interface UseCopilotSessionsResult {
  sessionsState: AsyncState<SessionListResponse>;
  refreshSessions: () => void;
  selectedSessionId: string | null;
  selectSession: (sessionId: string) => void;
  sessionDetailState: SessionDetailState;
  refreshDetail: () => void;
  creating: boolean;
  createError: ApiClientErrorShape | null;
  createSession: (title: string, datasetIds: string[]) => Promise<SessionDetail | null>;
  deletingSessionId: string | null;
  deleteError: ApiClientErrorShape | null;
  deleteSession: (sessionId: string) => Promise<void>;
  updatingSession: boolean;
  updateSessionError: ApiClientErrorShape | null;
  updateSessionContext: (datasetIds: string[]) => Promise<boolean>;
  sending: boolean;
  sendError: ApiClientErrorShape | null;
  pendingContent: string | null;
  sendMessage: (content: string) => Promise<boolean>;
  sqlState: SqlRunState;
  runSql: (sql: string, datasetId?: string) => Promise<boolean>;
}

function sortSummaries(items: SessionSummary[]): SessionSummary[] {
  return [...items].sort((left, right) => {
    const byUpdated = right.updated_at.localeCompare(left.updated_at);
    return byUpdated !== 0 ? byUpdated : right.id.localeCompare(left.id);
  });
}

function patchSummaryState(
  state: AsyncState<SessionListResponse>,
  sessionId: string,
  patch: Partial<SessionSummary>,
): AsyncState<SessionListResponse> {
  if (state.status !== 'success') {
    return state;
  }
  const items = state.data.items.map((item) =>
    item.id === sessionId ? { ...item, ...patch } : item,
  );
  return {
    status: 'success',
    data: {
      ...state.data,
      items: sortSummaries(items),
    },
  };
}

export function useCopilotSessions(): UseCopilotSessionsResult {
  const [sessionsState, setSessionsState] = useState<AsyncState<SessionListResponse>>({
    status: 'loading',
  });
  const [sessionsReloadToken, setSessionsReloadToken] = useState(0);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const selectedSessionIdRef = useRef<string | null>(null);
  const [detailState, setDetailState] = useState<SessionDetailState>({ status: 'idle' });
  const [detailReloadToken, setDetailReloadToken] = useState(0);
  const pendingDetailRef = useRef<SessionDetail | null>(null);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ApiClientErrorShape | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<ApiClientErrorShape | null>(null);
  const [updatingSession, setUpdatingSession] = useState(false);
  const [updateSessionError, setUpdateSessionError] = useState<ApiClientErrorShape | null>(
    null,
  );

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<ApiClientErrorShape | null>(null);
  const [pendingContent, setPendingContent] = useState<string | null>(null);
  const [sqlState, setSqlState] = useState<SqlRunState>({ status: 'idle' });

  useEffect(() => {
    selectedSessionIdRef.current = selectedSessionId;
  }, [selectedSessionId]);

  useEffect(() => {
    setSendError(null);
    setUpdateSessionError(null);
    setSqlState({ status: 'idle' });
  }, [selectedSessionId]);

  const refreshSessions = useCallback(() => {
    setSessionsReloadToken((previous) => previous + 1);
  }, []);

  const refreshDetail = useCallback(() => {
    setDetailReloadToken((previous) => previous + 1);
  }, []);

  const selectSession = useCallback((sessionId: string) => {
    setSelectedSessionId(sessionId);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setSessionsState({ status: 'loading' });

    sessionsApi
      .list(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setSessionsState({ status: 'success', data });
        setSelectedSessionId((current) => {
          if (current && data.items.some((item) => item.id === current)) {
            return current;
          }
          return data.items[0]?.id ?? null;
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setSessionsState({
          status: 'error',
          error: toErrorShape(error, 'Unable to load sessions.'),
        });
      });

    return () => {
      controller.abort();
    };
  }, [sessionsReloadToken]);

  useEffect(() => {
    if (!selectedSessionId) {
      setDetailState({ status: 'idle' });
      return;
    }

    const preset = pendingDetailRef.current;
    if (preset && preset.id === selectedSessionId) {
      pendingDetailRef.current = null;
      setDetailState({ status: 'success', data: preset });
      return;
    }

    const controller = new AbortController();
    setDetailState({ status: 'loading' });

    sessionsApi
      .get(selectedSessionId, controller.signal)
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
          error: toErrorShape(error, 'Unable to load the session.'),
        });
      });

    return () => {
      controller.abort();
    };
  }, [selectedSessionId, detailReloadToken]);

  const createSession = useCallback(
    async (title: string, datasetIds: string[]): Promise<SessionDetail | null> => {
      setCreating(true);
      setCreateError(null);
      try {
        const trimmedTitle = title.trim();
        const detail = await sessionsApi.create({
          title: trimmedTitle.length > 0 ? trimmedTitle : undefined,
          dataset_ids: datasetIds,
        });
        pendingDetailRef.current = detail;
        const summary: SessionSummary = {
          id: detail.id,
          title: detail.title,
          dataset_ids: detail.dataset_ids,
          message_count: detail.messages.length,
          created_at: detail.created_at,
          updated_at: detail.updated_at,
        };
        setSessionsState((previous) => {
          if (previous.status !== 'success') {
            return previous;
          }
          const exists = previous.data.items.some((item) => item.id === detail.id);
          return {
            status: 'success',
            data: {
              ...previous.data,
              items: sortSummaries([summary, ...previous.data.items]),
              total: previous.data.total + (exists ? 0 : 1),
            },
          };
        });
        setSelectedSessionId(detail.id);
        setDetailState({ status: 'success', data: detail });
        if (sessionsState.status !== 'success') {
          refreshSessions();
        }
        return detail;
      } catch (error: unknown) {
        setCreateError(toErrorShape(error, 'Unable to create the session.'));
        return null;
      } finally {
        setCreating(false);
      }
    },
    [refreshSessions, sessionsState.status],
  );

  const deleteSession = useCallback(
    async (sessionId: string): Promise<void> => {
      setDeletingSessionId(sessionId);
      setDeleteError(null);
      try {
        await sessionsApi.delete(sessionId);
        const previousState = sessionsState;
        setSessionsState((previous) => {
          if (previous.status !== 'success') {
            return previous;
          }
          return {
            status: 'success',
            data: {
              ...previous.data,
              items: previous.data.items.filter((item) => item.id !== sessionId),
              total: Math.max(0, previous.data.total - 1),
            },
          };
        });
        if (selectedSessionIdRef.current === sessionId) {
          pendingDetailRef.current = null;
          const nextId =
            previousState.status === 'success'
              ? (previousState.data.items.find((item) => item.id !== sessionId)?.id ?? null)
              : null;
          setSelectedSessionId(nextId);
          if (!nextId) {
            setDetailState({ status: 'idle' });
          }
        }
      } catch (error: unknown) {
        setDeleteError(toErrorShape(error, 'Unable to delete the session.'));
      } finally {
        setDeletingSessionId(null);
      }
    },
    [sessionsState],
  );

  const updateSessionContext = useCallback(
    async (datasetIds: string[]): Promise<boolean> => {
      const sessionId = selectedSessionIdRef.current;
      if (!sessionId) {
        return false;
      }
      setUpdatingSession(true);
      setUpdateSessionError(null);
      try {
        const detail = await sessionsApi.update(sessionId, { dataset_ids: datasetIds });
        if (selectedSessionIdRef.current === sessionId) {
          setDetailState({ status: 'success', data: detail });
        }
        setSessionsState((previous) =>
          patchSummaryState(previous, sessionId, {
            title: detail.title,
            dataset_ids: detail.dataset_ids,
            message_count: detail.messages.length,
            updated_at: detail.updated_at,
          }),
        );
        return true;
      } catch (error: unknown) {
        setUpdateSessionError(
          toErrorShape(error, 'Unable to update the session dataset context.'),
        );
        return false;
      } finally {
        setUpdatingSession(false);
      }
    },
    [],
  );

  const sendMessage = useCallback(async (content: string): Promise<boolean> => {
    const sessionId = selectedSessionIdRef.current;
    if (!sessionId) {
      return false;
    }
    setSending(true);
    setSendError(null);
    setPendingContent(content);
    try {
      const exchange = await sessionsApi.sendMessage(sessionId, { content });
      if (selectedSessionIdRef.current === sessionId) {
        setDetailState({ status: 'success', data: exchange.session });
      }
      setSessionsState((previous) =>
        patchSummaryState(previous, sessionId, {
          message_count: exchange.session.messages.length,
          updated_at: exchange.session.updated_at,
          dataset_ids: exchange.session.dataset_ids,
          title: exchange.session.title,
        }),
      );
      return true;
    } catch (error: unknown) {
      setSendError(toErrorShape(error, 'Unable to get a Copilot response.'));
      return false;
    } finally {
      setSending(false);
      setPendingContent(null);
    }
  }, []);

  const runSql = useCallback(
    async (sql: string, datasetId?: string): Promise<boolean> => {
      const sessionId = selectedSessionIdRef.current;
      if (!sessionId) {
        return false;
      }
      setSqlState({ status: 'loading' });
      try {
        const data = await sessionsApi.executeSql(sessionId, {
          sql,
          dataset_id: datasetId,
        });
        if (selectedSessionIdRef.current === sessionId) {
          setSqlState({ status: 'success', data });
        }
        return true;
      } catch (error: unknown) {
        if (selectedSessionIdRef.current === sessionId) {
          setSqlState({
            status: 'error',
            error: toErrorShape(error, 'Unable to execute SQL.'),
          });
        }
        return false;
      }
    },
    [],
  );

  return {
    sessionsState,
    refreshSessions,
    selectedSessionId,
    selectSession,
    sessionDetailState: detailState,
    refreshDetail,
    creating,
    createError,
    createSession,
    deletingSessionId,
    deleteError,
    deleteSession,
    updatingSession,
    updateSessionError,
    updateSessionContext,
    sending,
    sendError,
    pendingContent,
    sendMessage,
    sqlState,
    runSql,
  };
}
