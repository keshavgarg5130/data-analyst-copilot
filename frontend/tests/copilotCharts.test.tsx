import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { sessionsApi } from '../src/api/sessions';
import type { ChatMessage } from '../src/api/types';
import { makeChart, makeDataset, makeSessionDetail, mockWorkspaceApis, NOW, seedSelection } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales.csv'), makeDataset('d2', 'marketing.csv')];

const CHART_ARGS = {
  dataset_id: 'd1',
  chart_type: 'bar',
  title: 'Revenue by channel',
  x_column: 'channel',
  y_column: 'revenue',
  aggregation: 'sum',
  filters: [{ column: 'category', operator: '=', value: 'Books' }],
  limit: 10,
};

function assistantWithChart(): ChatMessage {
  return {
    id: 'm2',
    session_id: 's1',
    role: 'assistant',
    content: 'Online leads Books revenue.',
    tool_calls: [{ id: 'c1', name: 'generate_chart_data', arguments: CHART_ARGS }],
    tool_results: [{ name: 'generate_chart_data', status: 'success', summary: 'Generated chart data.' }],
    chart_data: makeChart('bar', { dataset_id: 'd1', title: 'Revenue by channel' }),
    created_at: NOW,
  };
}

function mockSavedSession(datasetIds: string[], messages: ChatMessage[]) {
  const detail = makeSessionDetail({ dataset_ids: datasetIds, messages });
  vi.spyOn(sessionsApi, 'get').mockResolvedValue(detail);
  return detail;
}

describe('Copilot charts and session context', () => {
  it('pins a Copilot chart and re-computes it on Charts & Analytics with the same spec', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({
      datasets: DATASETS,
      sessions: [{ id: 's1', title: 'Analysis', dataset_ids: ['d1'], message_count: 1, created_at: NOW, updated_at: NOW }],
    });
    mockSavedSession(['d1'], [assistantWithChart()]);
    seedSelection(['d1']);

    const view = renderApp('/copilot');
    await user.click(await screen.findByRole('button', { name: /pin to charts & analytics/i }));
    expect(screen.getByRole('button', { name: /pinned to charts & analytics/i })).toBeDisabled();
    view.unmount();

    renderApp('/charts');
    const pinned = await screen.findByRole('region', { name: /pinned charts/i });
    expect(await within(pinned).findByText('From AI Copilot')).toBeInTheDocument();
    expect(apis.generateChart).toHaveBeenCalledWith(
      'd1',
      {
        chart_type: 'bar',
        title: 'Revenue by channel',
        x_column: 'channel',
        y_column: 'revenue',
        aggregation: 'sum',
        limit: 10,
        filters: [{ column: 'category', operator: '=', value: 'Books' }],
      },
      expect.anything(),
    );
  });

  it('offers no pin action when the chart tool arguments were truncated', async () => {
    mockWorkspaceApis({
      datasets: DATASETS,
      sessions: [{ id: 's1', title: 'Analysis', dataset_ids: ['d1'], message_count: 1, created_at: NOW, updated_at: NOW }],
    });
    const message = assistantWithChart();
    message.tool_calls = [{ id: 'c1', name: 'generate_chart_data', arguments: { _truncated: true, preview: '{' } }];
    mockSavedSession(['d1'], [message]);

    renderApp('/copilot');
    expect(await screen.findByText('Online leads Books revenue.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pin to charts & analytics/i })).not.toBeInTheDocument();
  });

  it('applies the workspace selection to the open session without losing the conversation', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({
      datasets: DATASETS,
      sessions: [{ id: 's1', title: 'Analysis', dataset_ids: ['d1'], message_count: 1, created_at: NOW, updated_at: NOW }],
    });
    const detail = mockSavedSession(['d1'], [assistantWithChart()]);
    const update = vi
      .spyOn(sessionsApi, 'update')
      .mockImplementation(async (_id, input) => ({ ...detail, dataset_ids: input.dataset_ids ?? detail.dataset_ids }));
    seedSelection(['d1', 'd2']);

    renderApp('/copilot');
    expect(await screen.findByText(/this session analyzes 1 dataset, but 2 are selected/i)).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /use workspace selection \(2\)/i }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('s1', { dataset_ids: ['d1', 'd2'] }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /use workspace selection/i })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Online leads Books revenue.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /marketing\.csv/i })).toBeChecked();
  });
});
