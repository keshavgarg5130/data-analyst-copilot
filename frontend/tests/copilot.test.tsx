import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import * as sessionsApi from '../src/api/sessions';
import { asChartRequest } from '../src/pages/CopilotPage';
import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales'), makeDataset('d2', 'marketing')];

describe('AI Copilot', () => {
  it('sends every selected dataset ID with the question and shows the answer', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' } });
    const ask = vi.spyOn(sessionsApi, 'askQuestion').mockResolvedValue({
      answer: 'Revenue grew 12%.',
      model: 'm',
      dataset_ids: ['d1', 'd2'],
      active_dataset_id: 'd1',
      sql: null,
      columns: [{ name: 'month' }, { name: 'revenue' }],
      rows: [['2026-01', 100]],
      chart_spec: null,
    });
    renderApp('/copilot');

    const input = await screen.findByLabelText(/ask a question/i);
    await waitFor(() => expect(input).toBeEnabled());
    await user.type(input, 'How did revenue change?');
    await user.click(screen.getByRole('button', { name: /^ask$/i }));

    expect(ask).toHaveBeenCalledWith('s1', 'How did revenue change?', ['d1', 'd2']);
    expect(await screen.findByText('Revenue grew 12%.')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-01' })).toBeInTheDocument();
  });

  it('uses the updated selection for follow-up questions without losing the conversation', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' } });
    const ask = vi.spyOn(sessionsApi, 'askQuestion').mockImplementation(async (_s, q, ids) => ({
      answer: `answer to ${q}`, model: 'm', dataset_ids: ids, active_dataset_id: ids[0] ?? null, sql: null, columns: null, rows: null, chart_spec: null,
    }));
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
    expect(asChartRequest({ chart_type: 'bar', x_field: 'region', y_field: 'sales' })).toEqual({
      chart_type: 'bar', x_field: 'region', y_field: 'sales',
    });
    expect(asChartRequest({ chart_type: 'donut', x_field: 'a' })).toBeNull();
    expect(asChartRequest('bar')).toBeNull();
  });
});
