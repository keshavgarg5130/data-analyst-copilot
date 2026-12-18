import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import * as datasetsApi from '../src/api/datasets';
import type { ChartResponse } from '../src/api/types';
import { ChartCard } from '../src/features/charts/ChartCard';
import { ChartRenderer, sanitizeChart } from '../src/features/charts/ChartRenderer';
import { makeChart, makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

describe('ChartRenderer', () => {
  it.each(['bar', 'line', 'pie', 'scatter', 'histogram'] as const)('renders a %s chart as SVG', (type) => {
    const { container } = render(<ChartRenderer chart={makeChart(type)} />);
    expect(screen.getByTestId(`chart-${type}`)).toBeInTheDocument();
    expect(container.querySelector('svg.recharts-surface')).not.toBeNull();
  });

  it('renders axis labels for cartesian charts', () => {
    render(<ChartRenderer chart={makeChart('bar')} />);
    expect(screen.getByText('Category')).toBeInTheDocument();
    expect(screen.getByText('Total Revenue')).toBeInTheDocument();
  });

  it('shows an empty state for empty data', () => {
    render(<ChartRenderer chart={makeChart('bar', { data: [] })} />);
    expect(screen.getByText(/no plottable data/i)).toBeInTheDocument();
  });

  it('drops invalid points and never crashes on malformed payloads', () => {
    const malformed = makeChart('line', {
      data: [
        { x: 'a', y: Number.NaN },
        { x: null, y: 3 },
        { x: 'b', y: 'oops' as unknown as number },
        { x: 'c', y: 5 },
      ],
    });
    expect(sanitizeChart(malformed).categorical).toEqual([{ label: 'c', value: 5 }]);
    render(<ChartRenderer chart={malformed} />);
    expect(screen.getByTestId('chart-line')).toBeInTheDocument();

    const broken = { ...makeChart('scatter'), data: null } as unknown as ChartResponse;
    render(<ChartRenderer chart={broken} />);
    expect(screen.getAllByText(/no plottable data/i).length).toBeGreaterThan(0);
  });
});

describe('ChartCard', () => {
  it('shows source, expands into a dialog and exports CSV', async () => {
    const user = userEvent.setup();
    const createUrl = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(<ChartCard chart={makeChart('bar', { title: 'Revenue by category' })} />);
    expect(screen.getByText('sales')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /download data for revenue by category/i }));
    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = (createUrl.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toBe('Category,Total Revenue\nBooks,120\nGames,80');
    expect(click).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /expand revenue by category/i }));
    const dialog = screen.getByRole('dialog', { name: 'Revenue by category' });
    expect(within(dialog).getByRole('cell', { name: 'Books' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Charts & Analytics page', () => {
  it('shows an empty state when there are no datasets', async () => {
    mockWorkspaceApis();
    renderApp('/charts');
    expect(await screen.findByText(/no data to visualize yet/i)).toBeInTheDocument();
  });

  it('renders backend chart suggestions for each selected dataset and pins one', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({
      datasets: [makeDataset('d1', 'sales'), makeDataset('d2', 'ads')],
      session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' },
    });
    vi.spyOn(datasetsApi, 'getDataset').mockResolvedValue({ ...makeDataset('d1', 'sales'), columns: [], sample_rows: [] });
    apis.suggestions.mockImplementation(async (id) => ({
      dataset_id: id,
      dataset_name: id === 'd1' ? 'sales' : 'ads',
      charts: id === 'd1'
        ? [makeChart('line', { title: 'Monthly Total Revenue trend' }), makeChart('pie', { title: 'Share by channel' })]
        : [makeChart('scatter', { title: 'Spend vs Revenue', dataset_id: 'd2', dataset_name: 'ads' })],
    }));
    const compute = vi.spyOn(datasetsApi, 'computeChart').mockResolvedValue(makeChart('line', { title: 'Monthly Total Revenue trend' }));
    renderApp('/charts');

    expect(await screen.findByRole('article', { name: 'Monthly Total Revenue trend' })).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'Spend vs Revenue' })).toBeInTheDocument();
    expect(apis.suggestions).toHaveBeenCalledWith('d1', expect.anything());
    expect(apis.suggestions).toHaveBeenCalledWith('d2', expect.anything());

    await user.click(screen.getByRole('button', { name: /pin monthly total revenue trend/i }));
    const pinned = screen.getByRole('region', { name: /pinned charts/i });
    await waitFor(() => expect(within(pinned).getByRole('article', { name: 'Monthly Total Revenue trend' })).toBeInTheDocument());
    expect(compute).toHaveBeenCalledWith('d1', expect.objectContaining({ chart_type: 'line' }), expect.anything());
    expect(JSON.parse(window.localStorage.getItem('dac.pinnedCharts.s1') ?? '[]')).toHaveLength(1);
  });

  it('shows a per-dataset error with retry when suggestions fail', async () => {
    const apis = mockWorkspaceApis({ datasets: [makeDataset('d1', 'sales')], session: { dataset_ids: ['d1'], active_dataset_id: 'd1' } });
    vi.spyOn(datasetsApi, 'getDataset').mockResolvedValue({ ...makeDataset('d1', 'sales'), columns: [], sample_rows: [] });
    apis.suggestions.mockRejectedValue(new ApiClientError({ code: 'QUERY_EXECUTION_ERROR', message: 'Chart suggestion failed.', statusCode: 400 }));
    renderApp('/charts');
    expect(await screen.findByText(/could not compute charts for sales/i)).toBeInTheDocument();
  });
});
