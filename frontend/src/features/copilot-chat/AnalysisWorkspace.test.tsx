import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../../api/client';
import { datasetsApi } from '../../api/datasets';
import { sessionsApi } from '../../api/sessions';
import type {
  ChatMessage,
  DatasetListResponse,
  DatasetSummary,
  MessageExchangeResponse,
  SessionDetail,
  SessionListResponse,
  SessionSqlExecution,
  SessionSummary,
} from '../../api/types';
import { datasetRelationName } from '../../utils/dataset';
import { AnalysisWorkspace } from './AnalysisWorkspace';

const NOW = '2026-12-18T10:00:00Z';
const DATASET_ID = '11111111-1111-4111-8111-111111111111';
const DATASET_ID_2 = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID_2 = '44444444-4444-4444-8444-444444444444';
const RELATION = datasetRelationName(DATASET_ID);
const SQL = `SELECT region, SUM(amount) AS total FROM ${RELATION} GROUP BY region`;

function makeDataset(id: string, filename: string): DatasetSummary {
  return {
    id,
    filename,
    file_size: 2048,
    row_count: 3,
    column_count: 2,
    created_at: NOW,
    updated_at: NOW,
  };
}

const SALES_DATASET = makeDataset(DATASET_ID, 'sales.csv');
const RETURNS_DATASET = makeDataset(DATASET_ID_2, 'returns.csv');

function makeDatasetList(items: DatasetSummary[]): DatasetListResponse {
  return { items, total: items.length, limit: 20, offset: 0 };
}

function makeSessionSummary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: SESSION_ID,
    title: 'Revenue review',
    dataset_ids: [DATASET_ID],
    message_count: 0,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

function makeSessionDetail(overrides: Partial<SessionDetail> = {}): SessionDetail {
  return {
    id: SESSION_ID,
    title: 'Revenue review',
    dataset_ids: [DATASET_ID],
    messages: [],
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

function makeSessionList(items: SessionSummary[]): SessionListResponse {
  return { items, total: items.length, limit: 50, offset: 0 };
}

function makeUserMessage(content: string, sessionId = SESSION_ID): ChatMessage {
  return {
    id: 'user-message-1',
    session_id: sessionId,
    role: 'user',
    content,
    created_at: NOW,
  };
}

function makeAssistantMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'assistant-message-1',
    session_id: SESSION_ID,
    role: 'assistant',
    content: 'North leads revenue with 100.',
    tool_calls: [
      {
        id: 'call-1',
        name: 'execute_readonly_sql',
        arguments: { sql: SQL, dataset_id: DATASET_ID },
      },
    ],
    tool_results: [
      {
        name: 'execute_readonly_sql',
        status: 'success',
        summary: 'Executed read-only SQL returning 1 row(s).',
      },
    ],
    table_data: {
      dataset_id: DATASET_ID,
      columns: ['region', 'total'],
      rows: [{ region: 'North', total: 100 }],
      row_count: 1,
      truncated: false,
    },
    chart_data: {
      dataset_id: DATASET_ID,
      chart_type: 'bar',
      title: 'Revenue by region',
      x_label: 'region',
      y_label: 'total',
      series: [{ name: 'total', data: [{ x: 'North', y: 100 }] }],
      data: [{ x: 'North', y: 100 }],
      truncated: false,
    },
    assumptions: ['Amounts are grouped by region.'],
    limitations: ['Demo rows only.'],
    created_at: NOW,
    ...overrides,
  };
}

function makeExchange(question: string): MessageExchangeResponse {
  const userMessage = makeUserMessage(question);
  const assistantMessage = makeAssistantMessage();
  return {
    session: makeSessionDetail({ messages: [userMessage, assistantMessage] }),
    user_message: userMessage,
    assistant_message: assistantMessage,
  };
}

function makeSqlExecution(): SessionSqlExecution {
  return {
    session_id: SESSION_ID,
    dataset_id: DATASET_ID,
    sql: SQL,
    columns: ['region', 'total'],
    rows: [{ region: 'North', total: 120 }],
    row_count: 1,
    truncated: false,
    duration_ms: 12,
    assumptions: ['Direct SQL ran read-only.'],
  };
}

function mockDatasets(items: DatasetSummary[] = [SALES_DATASET]) {
  return vi.spyOn(datasetsApi, 'list').mockResolvedValue(makeDatasetList(items));
}

describe('AnalysisWorkspace', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a session loading state before an empty list resolves', async () => {
    mockDatasets([]);
    let resolveSessions!: (value: SessionListResponse) => void;
    vi.spyOn(sessionsApi, 'list').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSessions = resolve;
        }),
    );

    render(<AnalysisWorkspace />);

    expect(screen.getAllByText(/loading sessions\.\.\./i).length).toBeGreaterThan(0);

    await act(async () => {
      resolveSessions(makeSessionList([]));
    });

    expect(await screen.findByText(/no sessions yet/i)).toBeInTheDocument();
    expect(screen.getByText(/start a new analysis session/i)).toBeInTheDocument();
  });

  it('creates a session, attaches a single dataset by default, and enables starter prompts', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([]));
    const createSpy = vi
      .spyOn(sessionsApi, 'create')
      .mockResolvedValue(makeSessionDetail({ title: 'Q4 review' }));

    render(<AnalysisWorkspace />);

    expect(await screen.findByText(/no sessions yet/i)).toBeInTheDocument();

    const titleInput = screen.getByLabelText(/new session title/i);
    await user.type(titleInput, 'Q4 review');
    await user.click(screen.getByRole('button', { name: /^new$/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        title: 'Q4 review',
        dataset_ids: [DATASET_ID],
      });
    });
    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    expect(titleInput).toHaveValue('');
    expect(
      screen.getByRole('button', { name: /Summarize the data and give me the key business insights/i }),
    ).toBeEnabled();

    await user.click(
      screen.getByRole('button', { name: /Which region generated the highest revenue/i }),
    );
    expect(screen.getByLabelText(/ask a question about your datasets/i)).toHaveValue(
      'Which region generated the highest revenue?',
    );
  });

  it('shows a session list error and retries loading sessions', async () => {
    const user = userEvent.setup();
    mockDatasets([]);
    const listSpy = vi
      .spyOn(sessionsApi, 'list')
      .mockRejectedValueOnce(
        new ApiClientError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the backend API server.',
          statusCode: 0,
        }),
      )
      .mockResolvedValueOnce(makeSessionList([]));

    render(<AnalysisWorkspace />);

    expect(await screen.findByText(/unable to load sessions/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText(/no sessions yet/i)).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('resumes a saved session and renders tool activity, table, chart, and inspectable SQL', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(
      makeSessionList([makeSessionSummary({ message_count: 2 })]),
    );
    const detail = makeSessionDetail({
      messages: [makeUserMessage('Show revenue by region'), makeAssistantMessage()],
    });
    const getSpy = vi.spyOn(sessionsApi, 'get').mockResolvedValue(detail);

    render(<AnalysisWorkspace />);

    expect(await screen.findByText(/north leads revenue with 100/i)).toBeInTheDocument();
    expect(screen.getByText('Revenue by region')).toBeInTheDocument();
    expect(screen.getByText(/executed read-only sql returning 1 row/i)).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Revenue by region chart' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Amounts are grouped by region.')).toBeInTheDocument();
    expect(screen.getByText('Demo rows only.')).toBeInTheDocument();

    const resultTable = screen.getByRole('table');
    expect(within(resultTable).getByText('region')).toBeInTheDocument();
    expect(within(resultTable).getByText('North')).toBeInTheDocument();
    expect(within(resultTable).getByText('100')).toBeInTheDocument();

    expect(screen.getByText(SQL)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /edit in sql runner/i }));

    expect(screen.getByLabelText(/read-only sql/i)).toHaveValue(SQL);
    expect(screen.getByLabelText(/sql dataset/i)).toHaveValue(DATASET_ID);
    expect(getSpy).toHaveBeenCalledWith(SESSION_ID, expect.anything());
    expect(screen.queryByText(/starter questions/i)).not.toBeInTheDocument();
  });

  it('switches to another saved session', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    const firstSummary = makeSessionSummary({ id: SESSION_ID, title: 'First session' });
    const secondSummary = makeSessionSummary({
      id: SESSION_ID_2,
      title: 'Second session',
      message_count: 1,
    });
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(
      makeSessionList([firstSummary, secondSummary]),
    );
    vi.spyOn(sessionsApi, 'get').mockImplementation((sessionId) =>
      Promise.resolve(
        sessionId === SESSION_ID
          ? makeSessionDetail({ id: SESSION_ID, title: 'First session' })
          : makeSessionDetail({
              id: SESSION_ID_2,
              title: 'Second session',
              messages: [makeUserMessage('Second question', SESSION_ID_2)],
            }),
      ),
    );

    render(<AnalysisWorkspace />);

    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /^Second session/i }));

    expect(await screen.findByText('Second question')).toBeInTheDocument();
    expect(screen.getAllByText('Second session').length).toBeGreaterThan(0);
  });

  it('deletes the selected session and returns to the empty state', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(makeSessionDetail());
    const deleteSpy = vi.spyOn(sessionsApi, 'delete').mockResolvedValue(undefined);

    render(<AnalysisWorkspace />);

    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /delete session revenue review/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(SESSION_ID);
    });
    expect(await screen.findByText(/no sessions yet/i)).toBeInTheDocument();
    expect(screen.getByText(/start a new analysis session/i)).toBeInTheDocument();
  });

  it('updates session dataset context when a workspace dataset is attached', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET, RETURNS_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(makeSessionDetail());
    const updateSpy = vi.spyOn(sessionsApi, 'update').mockResolvedValue(
      makeSessionDetail({ dataset_ids: [DATASET_ID, DATASET_ID_2] }),
    );

    render(<AnalysisWorkspace />);

    const salesCheckbox = await screen.findByRole('checkbox', { name: /sales\.csv/i });
    expect(salesCheckbox).toBeChecked();
    const returnsCheckbox = screen.getByRole('checkbox', { name: /returns\.csv/i });
    expect(returnsCheckbox).not.toBeChecked();

    await user.click(returnsCheckbox);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(SESSION_ID, {
        dataset_ids: [DATASET_ID, DATASET_ID_2],
      });
    });
    await waitFor(() => {
      expect(returnsCheckbox).toBeChecked();
    });
  });

  it('sends a question, shows pending state, renders artifacts, and clears the input', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(makeSessionDetail());
    let resolveSend!: (value: MessageExchangeResponse) => void;
    const sendSpy = vi.spyOn(sessionsApi, 'sendMessage').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSend = resolve;
        }),
    );

    render(<AnalysisWorkspace />);

    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    const composer = screen.getByLabelText(/ask a question about your datasets/i);
    await user.type(composer, 'Revenue by region');
    await user.click(screen.getByRole('button', { name: /ask copilot/i }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(SESSION_ID, { content: 'Revenue by region' });
    });
    expect(screen.getByRole('button', { name: /analyzing/i })).toBeDisabled();
    expect(screen.getByText(/copilot is analyzing your data/i)).toBeInTheDocument();
    const pendingMessage = screen.getByRole('article', { name: 'Your message' });
    expect(within(pendingMessage).getByText('Revenue by region')).toBeInTheDocument();

    await act(async () => {
      resolveSend(makeExchange('Revenue by region'));
    });

    expect(await screen.findByText(/north leads revenue with 100/i)).toBeInTheDocument();
    expect(composer).toHaveValue('');
    expect(screen.queryByText(/copilot is analyzing your data/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/2 messages/i).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('table')).getByText('North')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Revenue by region chart' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Amounts are grouped by region.')).toBeInTheDocument();
    expect(screen.getByText('Demo rows only.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /edit in sql runner/i }));
    expect(screen.getByLabelText(/read-only sql/i)).toHaveValue(SQL);
  });

  it('preserves the question after a missing-provider error and retries successfully', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(makeSessionDetail());
    const sendSpy = vi
      .spyOn(sessionsApi, 'sendMessage')
      .mockRejectedValueOnce(
        new ApiClientError({
          code: 'AI_PROVIDER_NOT_CONFIGURED',
          message: 'Gemini provider is not configured.',
          statusCode: 501,
        }),
      )
      .mockResolvedValueOnce(makeExchange('Which region leads?'));

    render(<AnalysisWorkspace />);

    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    const composer = screen.getByLabelText(/ask a question about your datasets/i);
    await user.type(composer, 'Which region leads?');
    await user.click(screen.getByRole('button', { name: /ask copilot/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/AI_PROVIDER_NOT_CONFIGURED/);
    expect(alert).toHaveTextContent(/GEMINI_API_KEY/);
    expect(composer).toHaveValue('Which region leads?');

    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText(/north leads revenue with 100/i)).toBeInTheDocument();
    expect(sendSpy).toHaveBeenCalledTimes(2);
    expect(sendSpy).toHaveBeenLastCalledWith(SESSION_ID, { content: 'Which region leads?' });
    expect(composer).toHaveValue('');
  });

  it('runs inspected SQL with a loading state and renders bounded results', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(
      makeSessionDetail({
        messages: [makeUserMessage('Revenue by region'), makeAssistantMessage()],
      }),
    );
    let resolveSql!: (value: SessionSqlExecution) => void;
    const executeSpy = vi.spyOn(sessionsApi, 'executeSql').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSql = resolve;
        }),
    );

    render(<AnalysisWorkspace />);

    await screen.findByText(/north leads revenue with 100/i);
    await user.click(screen.getByRole('button', { name: /edit in sql runner/i }));
    await user.click(screen.getByRole('button', { name: /use select template/i }));

    const expectedSql = `SELECT * FROM ${RELATION} LIMIT 20`;
    const sqlInput = screen.getByLabelText(/read-only sql/i);
    expect(sqlInput).toHaveValue(expectedSql);
    await user.click(screen.getByRole('button', { name: /run read-only sql/i }));

    await waitFor(() => {
      expect(executeSpy).toHaveBeenCalledWith(SESSION_ID, {
        sql: expectedSql,
        dataset_id: DATASET_ID,
      });
    });
    expect(screen.getByRole('button', { name: /running sql/i })).toBeDisabled();
    expect(screen.getByText('Running read-only SQL...')).toBeInTheDocument();

    const result = { ...makeSqlExecution(), sql: expectedSql, truncated: true };
    await act(async () => {
      resolveSql(result);
    });

    expect(await screen.findByText(/returned 1 row in 12 ms/i)).toBeInTheDocument();
    expect(screen.getAllByText('Truncated').length).toBeGreaterThan(0);
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('Direct SQL ran read-only.')).toBeInTheDocument();
  });

  it('shows SQL execution errors without discarding the edited query', async () => {
    const user = userEvent.setup();
    mockDatasets([SALES_DATASET]);
    vi.spyOn(sessionsApi, 'list').mockResolvedValue(makeSessionList([makeSessionSummary()]));
    vi.spyOn(sessionsApi, 'get').mockResolvedValue(makeSessionDetail());
    vi.spyOn(sessionsApi, 'executeSql').mockRejectedValue(
      new ApiClientError({
        code: 'UNSAFE_QUERY',
        message: 'Only read-only SELECT statements are allowed.',
        statusCode: 422,
      }),
    );

    render(<AnalysisWorkspace />);

    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /use select template/i }));
    const sqlInput = screen.getByLabelText(/read-only sql/i);
    await user.click(screen.getByRole('button', { name: /run read-only sql/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/SQL execution failed/i);
    expect(alert).toHaveTextContent(/UNSAFE_QUERY/);
    expect(alert).toHaveTextContent(/only read-only select statements/i);
    expect(sqlInput).toHaveValue(`SELECT * FROM ${RELATION} LIMIT 20`);
  });
});
