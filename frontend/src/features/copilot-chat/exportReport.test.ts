import { describe, expect, it } from 'vitest';

import type { SessionDetail } from '../../api/types';
import { buildSessionReport } from './exportReport';

const SESSION: SessionDetail = {
  id: 's1',
  title: 'Q1 review',
  dataset_ids: ['d1', 'd2'],
  created_at: '',
  updated_at: '',
  messages: [
    { id: 'm1', session_id: 's1', role: 'user', content: 'Which region generated the highest revenue?', created_at: '' },
    {
      id: 'm2',
      session_id: 's1',
      role: 'assistant',
      content: 'West leads with 1200.',
      tool_calls: [{ id: 'c1', name: 'execute_readonly_sql', arguments: { sql: 'SELECT region FROM ds_1' } }],
      tool_results: [{ name: 'execute_readonly_sql', status: 'success', summary: 'Returned 1 row.' }],
      table_data: { columns: ['region', 'revenue'], rows: [{ region: 'West|North', revenue: 1200 }], row_count: 1, truncated: false },
      chart_data: {
        dataset_id: 'd1',
        chart_type: 'bar',
        title: 'Revenue by region',
        x_label: 'region',
        y_label: 'revenue',
        series: [],
        data: [{ x: 'West', y: 1200 }],
        truncated: false,
      },
      assumptions: ['Revenue excludes refunds.'],
      limitations: ['Demo data.'],
      created_at: '',
    },
  ],
};

describe('buildSessionReport', () => {
  it('includes datasets, questions, answers, SQL, tables, charts and notes', () => {
    const report = buildSessionReport(SESSION, new Map([['d1', 'sales.csv']]), new Date('2026-12-18T00:00:00Z'));

    expect(report).toContain('# Q1 review — Analysis Report');
    expect(report).toContain('- sales.csv\n- d2');
    expect(report).toContain('## Q1. Which region generated the highest revenue?');
    expect(report).toContain('West leads with 1200.');
    expect(report).toContain('```sql\nSELECT region FROM ds_1\n```');
    expect(report).toContain('| West\\|North | 1200 |');
    expect(report).toContain('**Chart: Revenue by region** (bar)');
    expect(report).toContain('- Revenue excludes refunds.');
    expect(report).toContain('- Demo data.');
  });

  it('handles an empty session', () => {
    expect(buildSessionReport({ ...SESSION, messages: [] }, new Map())).toContain('No questions have been asked');
  });
});
