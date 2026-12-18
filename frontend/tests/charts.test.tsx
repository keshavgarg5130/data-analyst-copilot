import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import type { ChartData } from '../src/api/types';
import { ChartCard } from '../src/features/charts/ChartCard';
import { ChartRenderer, sanitizeChart } from '../src/features/charts/ChartRenderer';
import { planCharts } from '../src/features/charts/suggestions';
import { makeChart, makeColumn, makeDataset, makeDetail, mockWorkspaceApis, seedSelection } from './fixtures';
import { renderApp } from './renderApp';

describe('ChartRenderer', () => {
  it.each(['bar', 'line', 'pie', 'scatter', 'histogram'] as const)('renders a %s chart as SVG', (type) => {
    const { container } = render(<ChartRenderer chart={makeChart(type)} />);
    expect(screen.getByTestId(`chart-${type}`)).toBeInTheDocument();
    expect(container.querySelector('svg.recharts-surface')).not.toBeNull();
  });

  it('renders axis labels for cartesian charts', () => {
    render(<ChartRenderer chart={makeChart('bar')} />);
    expect(screen.getByText('category')).toBeInTheDocument();
    expect(screen.getByText('sum of revenue')).toBeInTheDocument();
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

    const broken = { ...makeChart('scatter'), data: null } as unknown as ChartData;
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

    render(<ChartCard chart={makeChart('bar', { title: 'Revenue by category' })} datasetName="sales.csv" />);
    expect(screen.getByText('sales.csv')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /download data for revenue by category/i }));
    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = (createUrl.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toBe('category,sum of revenue\nBooks,120\nGames,80');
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

  it('computes suggested charts from each selected dataset profile and pins one', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: [makeDataset('d1', 'sales.csv'), makeDataset('d2', 'ads.csv')] });
    seedSelection(['d1', 'd2']);
    renderApp('/charts');

    expect(await screen.findByRole('region', { name: /suggested charts for sales\.csv/i })).toBeInTheDocument();
    const sales = screen.getByRole('region', { name: /suggested charts for sales\.csv/i });
    expect(await within(sales).findByRole('article', { name: 'Monthly Revenue' })).toBeInTheDocument();
    expect(within(sales).getByRole('article', { name: 'Revenue by Category' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: /suggested charts for ads\.csv/i })).toBeInTheDocument();
    expect(apis.generateChart).toHaveBeenCalledWith('d1', expect.objectContaining({ chart_type: 'line', x_column: 'order_date', date_grain: 'month' }), expect.anything());
    expect(apis.generateChart).toHaveBeenCalledWith('d2', expect.anything(), expect.anything());

    await user.click(within(sales).getByRole('button', { name: /pin monthly revenue/i }));
    const pinned = screen.getByRole('region', { name: /pinned charts/i });
    await waitFor(() => expect(within(pinned).getByRole('article', { name: 'Monthly Revenue' })).toBeInTheDocument());
    const stored = JSON.parse(window.localStorage.getItem('dac.pinnedCharts') ?? '[]') as Array<{ datasetId: string; spec: { chart_type: string } }>;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ datasetId: 'd1', spec: { chart_type: 'line' } });
  });

  it('shows a per-dataset error with retry when every suggestion fails', async () => {
    const apis = mockWorkspaceApis({ datasets: [makeDataset('d1', 'sales.csv')] });
    seedSelection(['d1']);
    apis.generateChart.mockRejectedValue(new ApiClientError({ code: 'QUERY_EXECUTION_ERROR', message: 'Chart failed.', statusCode: 400 }));
    renderApp('/charts');
    expect(await screen.findByText(/could not compute charts for sales\.csv/i)).toBeInTheDocument();
  });
});

describe('chart planning', () => {
  it('plans line, bar, pie, histogram and scatter charts from real column types', () => {
    const plan = planCharts(makeDetail('d1', 'sales.csv'));
    expect(plan.map((p) => p.spec.chart_type)).toEqual(['line', 'bar', 'bar', 'pie', 'histogram', 'scatter']);
    expect(plan[0]?.spec).toMatchObject({ x_column: 'order_date', y_column: 'revenue', aggregation: 'sum', date_grain: 'month' });
    expect(plan.find((p) => p.spec.chart_type === 'scatter')?.spec).toMatchObject({ x_column: 'marketing_spend', y_column: 'revenue' });
    // Identifier columns are never treated as measures.
    expect(plan.some((p) => p.spec.y_column === 'order_id' || p.spec.x_column === 'order_id')).toBe(false);
    // Every spec stays within backend limits.
    expect(plan.every((p) => (p.spec.limit ?? 0) <= 50 && p.spec.title.length <= 120)).toBe(true);
  });

  it('falls back to row counts when there is no numeric measure', () => {
    const plan = planCharts(makeDetail('d1', 'x.csv', [makeColumn('region', 'categorical', { unique_count: 4 })]));
    expect(plan.map((p) => p.spec)).toEqual([
      expect.objectContaining({ chart_type: 'bar', aggregation: 'count', x_column: 'region' }),
      expect.objectContaining({ chart_type: 'pie', aggregation: 'count', y_column: null }),
    ]);
  });
});
