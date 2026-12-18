import { describe, expect, it } from 'vitest';

import type { ChatMessage } from '../../api/types';
import { chartSpecFromMessage } from './copilotChartSpec';

const chart = {
  dataset_id: 'd1',
  chart_type: 'line',
  title: 'Monthly revenue',
  x_label: 'order_date',
  y_label: 'sum of revenue',
  series: [],
  data: [],
  truncated: false,
};

function message(args: ChatMessage['tool_calls']): ChatMessage {
  return { id: 'm', session_id: 's', role: 'assistant', content: '', tool_calls: args, chart_data: chart, created_at: '' };
}

describe('chartSpecFromMessage', () => {
  it('uses the last generate_chart_data call matching the displayed chart', () => {
    const result = chartSpecFromMessage(
      message([
        { id: '1', name: 'generate_chart_data', arguments: { chart_type: 'line', title: 'Monthly revenue', x_column: 'old' } },
        { id: '2', name: 'aggregate_data', arguments: {} },
        {
          id: '3',
          name: 'generate_chart_data',
          arguments: { chart_type: 'line', title: 'Monthly revenue', x_column: 'order_date', y_column: 'revenue', aggregation: 'sum', date_grain: 'month' },
        },
      ]),
    );
    expect(result).toEqual({
      datasetId: 'd1',
      spec: { chart_type: 'line', title: 'Monthly revenue', x_column: 'order_date', y_column: 'revenue', aggregation: 'sum', date_grain: 'month' },
    });
  });

  it('returns null when no call reproduces the chart exactly', () => {
    expect(chartSpecFromMessage(message([]))).toBeNull();
    expect(
      chartSpecFromMessage(message([{ id: '1', name: 'generate_chart_data', arguments: { chart_type: 'bar', title: 'Monthly revenue', x_column: 'x' } }])),
    ).toBeNull();
    expect(
      chartSpecFromMessage(
        message([{ id: '1', name: 'generate_chart_data', arguments: { chart_type: 'line', title: 'Monthly revenue', x_column: 'x', filters: [{ column: 'c', operator: 'drop' }] } }]),
      ),
    ).toBeNull();
  });
});
