import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createSession,
  deleteSession,
  executeSessionSql,
  fetchSession,
  listSessions,
  sendSessionMessage,
  updateSession,
} from './sessions';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('sessions API wrappers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists, fetches, creates, updates, and deletes sessions with expected requests', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ items: [], total: 0, limit: 50, offset: 0 }),
      )
      .mockResolvedValueOnce(jsonResponse({ id: 'session-1' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'session-1' }, 201))
      .mockResolvedValueOnce(jsonResponse({ id: 'session-1' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await listSessions();
    await fetchSession('session-1');
    await createSession({ title: 'Revenue review', dataset_ids: ['dataset-1'] });
    await updateSession('session-1', { dataset_ids: ['dataset-1', 'dataset-2'] });
    await deleteSession('session-1');

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://localhost:8000/api/v1/sessions?limit=50');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://localhost:8000/api/v1/sessions/session-1');
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ title: 'Revenue review', dataset_ids: ['dataset-1'] }),
    });
    expect(fetchMock.mock.calls[3]?.[1]).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ dataset_ids: ['dataset-1', 'dataset-2'] }),
    });
    expect(fetchMock.mock.calls[4]?.[1]).toMatchObject({ method: 'DELETE' });
  });

  it('sends chat messages and executes direct session SQL through the expected endpoints', async () => {
    const messageResponse = {
      session: {
        id: 'session-1',
        title: 'Revenue review',
        dataset_ids: ['dataset-1'],
        messages: [],
        created_at: '2026-12-18T10:00:00Z',
        updated_at: '2026-12-18T10:00:00Z',
      },
      user_message: { id: 'm1' },
      assistant_message: { id: 'm2' },
    };
    const sqlResponse = {
      session_id: 'session-1',
      dataset_id: 'dataset-1',
      sql: 'SELECT 1',
      columns: ['one'],
      rows: [{ one: 1 }],
      row_count: 1,
      truncated: false,
      duration_ms: 4,
      assumptions: [],
    };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse(messageResponse))
      .mockResolvedValueOnce(jsonResponse(sqlResponse));

    await sendSessionMessage('session-1', { content: 'Which region leads?' });
    await executeSessionSql('session-1', { sql: 'SELECT 1', dataset_id: 'dataset-1' });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://localhost:8000/api/v1/sessions/session-1/messages',
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ content: 'Which region leads?' }),
    });
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://localhost:8000/api/v1/sessions/session-1/sql',
    );
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ sql: 'SELECT 1', dataset_id: 'dataset-1' }),
    });
  });
});
