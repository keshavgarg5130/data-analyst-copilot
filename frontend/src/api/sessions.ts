import { apiRequest } from './client';
import type {
  MessageCreateInput,
  MessageExchangeResponse,
  SessionCreateInput,
  SessionDetail,
  SessionListResponse,
  SessionSqlExecution,
  SessionSqlInput,
  SessionUpdateInput,
} from './types';

export function listSessions(signal?: AbortSignal): Promise<SessionListResponse> {
  return apiRequest<SessionListResponse>('/api/v1/sessions?limit=50', { signal });
}

export function createSession(
  input: SessionCreateInput,
  signal?: AbortSignal,
): Promise<SessionDetail> {
  return apiRequest<SessionDetail>('/api/v1/sessions', {
    method: 'POST',
    body: input,
    signal,
  });
}

export function fetchSession(sessionId: string, signal?: AbortSignal): Promise<SessionDetail> {
  return apiRequest<SessionDetail>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, {
    signal,
  });
}

export function updateSession(
  sessionId: string,
  input: SessionUpdateInput,
  signal?: AbortSignal,
): Promise<SessionDetail> {
  return apiRequest<SessionDetail>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PATCH',
    body: input,
    signal,
  });
}

export function deleteSession(sessionId: string, signal?: AbortSignal): Promise<void> {
  return apiRequest<void>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    signal,
  });
}

export function sendSessionMessage(
  sessionId: string,
  input: MessageCreateInput,
  signal?: AbortSignal,
): Promise<MessageExchangeResponse> {
  return apiRequest<MessageExchangeResponse>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: 'POST',
      body: input,
      signal,
    },
  );
}

export function executeSessionSql(
  sessionId: string,
  input: SessionSqlInput,
  signal?: AbortSignal,
): Promise<SessionSqlExecution> {
  return apiRequest<SessionSqlExecution>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/sql`,
    {
      method: 'POST',
      body: input,
      signal,
    },
  );
}

export const sessionsApi = {
  list: listSessions,
  create: createSession,
  get: fetchSession,
  update: updateSession,
  delete: deleteSession,
  sendMessage: sendSessionMessage,
  executeSql: executeSessionSql,
};
