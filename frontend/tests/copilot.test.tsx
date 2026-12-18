import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import * as sessionsApi from '../src/api/sessions';
import { asChartRequest } from '../src/pages/CopilotPage';
import { makeChart, makeDataset, makeQueryResponse, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales'), makeDataset('d2', 'marketing')];

describe('AI Copilot', () => {
  it('sends every selected dataset ID with the question and shows the answer', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' } });
    const ask = vi.spyOn(sessionsApi, 'askQuestion').mockResolvedValue(
      makeQueryResponse({
        answer: 'Revenue grew 12%.',
        dataset_ids: ['d1', 'd2'],
        active_dataset_id: 'd1',
        sql: 'SELECT month, SUM(revenue) FROM ds_x GROUP BY 1',
        columns: [{ name: 'month', dtype: 'VARCHAR' }, { name: 'revenue', dtype: 'DOUBLE' }],
        rows: [['2026-01', 100]],
        row_count: 1,
      }),
    );
    renderApp('/copilot');

    const input = await screen.findByLabelText(/ask a question/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, 'How did revenue change?');
    await user.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(ask).toHaveBeenCalledWith('s1', 'How did revenue change?', ['d1', 'd2']);
    expect(await screen.findByText('Revenue grew 12%.')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-01' })).toBeInTheDocument();
    expect(screen.getByText('SQL used')).toBeInTheDocument();
    expect(screen.getByText(/SUM\(revenue\)/)).toBeInTheDocument();
  });

  it('renders an AI chart inline and pins it to Charts & Analytics', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1'], active_dataset_id: 'd1' } });
    vi.spyOn(sessionsApi, 'askQuestion').mockResolvedValue(
      makeQueryResponse({
        answer: 'Books lead.',
        dataset_ids: ['d1'],
        chart: makeChart('bar', { title: 'Revenue by category' }),
        chart_spec: { dataset_id: 'd1', chart_type: 'bar', x_field: 'category', y_field: 'revenue', aggregation: 'sum', limit: 20 },
      }),
    );
    renderApp('/copilot');
    const input = await screen.findByLabelText(/ask a question/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, 'chart it{Enter}');
    expect(await screen.findByRole('article', { name: 'Revenue by category' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /pin revenue by category/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/pinned to/i);
    const stored = JSON.parse(window.localStorage.getItem('dac.pinnedCharts.s1') ?? '[]') as Array<{ datasetId: string; spec: { aggregation: string } }>;
    expect(stored[0]?.datasetId).toBe('d1');
    expect(stored[0]?.spec.aggregation).toBe('sum');
  });

  it('loads saved conversation history from the server and clears it', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({
      datasets: DATASETS,
      session: { dataset_ids: ['d1'], active_dataset_id: 'd1' },
      messages: [
        { id: 'u1', role: 'user', content: 'Earlier question', dataset_ids: ['d1'], sql: null, columns: null, rows: null, truncated: false, chart: null, chart_spec: null, created_at: '2026-12-18T10:00:00Z' },
        { id: 'a1', role: 'assistant', content: 'Earlier answer', dataset_ids: ['d1'], sql: 'SELECT 1', columns: [{ name: 'x', dtype: 'INTEGER' }], rows: [[1]], truncated: false, chart: null, chart_spec: null, created_at: '2026-12-18T10:00:01Z' },
      ],
    });
    renderApp('/copilot');
    expect(await screen.findByText('Earlier answer')).toBeInTheDocument();
    expect(screen.getByText('Earlier question')).toBeInTheDocument();
    expect(apis.listMessages).toHaveBeenCalledWith('s1');
    await user.click(screen.getByRole('button', { name: /clear chat/i }));
    expect(apis.clearMessages).toHaveBeenCalledWith('s1');
    await waitFor(() => expect(screen.queryByText('Earlier answer')).not.toBeInTheDocument());
  });

  it('uses the updated selection for follow-up questions without losing the conversation', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' } });
    const ask = vi.spyOn(sessionsApi, 'askQuestion').mockImplementation(async (_s, q, ids) =>
      makeQueryResponse({ answer: `answer to ${q}`, dataset_ids: ids, active_dataset_id: ids[0] ?? null }),
    );
    renderApp('/copilot');
    const input = await screen.findByLabelText(/ask a question/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, 'first{Enter}');
    expect(await screen.findByText('answer to first')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { expanded: false }));
    const picker = screen.getByRole('group', { name: /dataset selection/i });
    await user.click(within(picker).getByRole('checkbox', { name: /sales/i }));
    await user.type(input, 'second{Enter}');

    expect(ask).toHaveBeenLastCalledWith('s1', 'second', ['d2']);
    expect(await screen.findByText('answer to second')).toBeInTheDocument();
    expect(screen.getByText('answer to first')).toBeInTheDocument();
  });

  it('explains when the AI provider is not configured (501)', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1'], active_dataset_id: 'd1' } });
    vi.spyOn(sessionsApi, 'askQuestion').mockRejectedValue(
      new ApiClientError({ code: 'AI_PROVIDER_NOT_CONFIGURED', message: 'not configured', statusCode: 501 }),
    );
    renderApp('/copilot');
    expect(await screen.findByRole('note')).toHaveTextContent(/not configured/i);
    const input = screen.getByLabelText(/ask a question/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, 'hello{Enter}');
    expect(await screen.findByText(/AI_PROVIDER_NOT_CONFIGURED/)).toBeInTheDocument();
    expect(screen.getByText('hello')).toBeInTheDocument();
  });

  it('disables asking when no datasets are selected', async () => {
    mockWorkspaceApis({ datasets: DATASETS });
    renderApp('/copilot');
    expect(await screen.findByText(/select datasets to begin/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ask a question/i)).toBeDisabled();
  });

  it('validates untrusted chart specs before offering to pin them', () => {
    expect(asChartRequest({ chart_type: 'bar', x_field: 'region', y_field: 'sales', aggregation: 'avg', time_grain: 'bogus' })).toEqual({
      chart_type: 'bar', x_field: 'region', y_field: 'sales', aggregation: 'avg',
    });
    expect(asChartRequest({ chart_type: 'donut', x_field: 'a' })).toBeNull();
    expect(asChartRequest('bar')).toBeNull();
  });
});
