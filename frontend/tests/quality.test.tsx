import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import * as workspaceApi from '../src/api/workspace';
import type { AnomalyReport } from '../src/api/workspaceTypes';
import { buildQualityReport } from '../src/features/quality/buildQuality';
import { makeColumn, makeDataset, makeDetail, mockWorkspaceApis, seedSelection } from './fixtures';
import { renderApp } from './renderApp';

const COLUMNS = [
  makeColumn('v', 'numeric', { unique_count: 5 }),
  makeColumn('note', 'categorical', { missing_count: 50, missing_percentage: 50, unique_count: 2 }),
  makeColumn('empty', 'categorical', { missing_count: 100, missing_percentage: 100, unique_count: 0 }),
  makeColumn('flag', 'categorical', { unique_count: 1 }),
];

const OUTLIERS: AnomalyReport = {
  dataset_id: 'd1',
  finding_count: 1,
  findings: [
    { method: 'iqr', column: 'v', severity: 'high', summary: '', details: { outlier_count: 3, lower_bound: 7, upper_bound: 16 } },
  ],
};

describe('quality report', () => {
  it('derives findings only from measured profile and outlier results', () => {
    const report = buildQualityReport(makeDetail('d1', 'x.csv', COLUMNS, 4), OUTLIERS);
    expect(report.missingCellCount).toBe(150);
    expect(report.missingCellPct).toBe(37.5);
    expect(report.findings.map((f) => [f.kind, f.column])).toEqual([
      ['duplicate_rows', null],
      ['iqr_outliers', 'v'],
      ['high_missing', 'note'],
      ['empty_column', 'empty'],
      ['constant_column', 'flag'],
    ]);
    const v = report.columns.find((c) => c.name === 'v');
    expect(v).toMatchObject({ outlierCount: 3, lowerBound: 7, upperBound: 16 });
    expect(report.columns.find((c) => c.name === 'note')?.outlierCount).toBeNull();
  });

  it('reports zero outliers for checked numeric columns and n/a when outliers were not computed', () => {
    const detail = makeDetail('d1', 'x.csv', [makeColumn('v', 'numeric')]);
    expect(buildQualityReport(detail, { dataset_id: 'd1', finding_count: 0, findings: [] }).columns[0]?.outlierCount).toBe(0);
    expect(buildQualityReport(detail, null).columns[0]?.outlierCount).toBeNull();
  });
});

describe('Data Quality page', () => {
  it('shows measured metrics, marks unsupported ones as n/a and switches datasets', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: [makeDataset('d1', 'sales.csv'), makeDataset('d2', 'ads.csv')] });
    seedSelection(['d1', 'd2']);
    apis.fetchDataset.mockImplementation(async (id) => makeDetail(id, `${id}.csv`, COLUMNS, 4));
    const outliers = vi.spyOn(workspaceApi, 'detectOutliers').mockResolvedValue(OUTLIERS);
    renderApp('/quality');

    expect(await screen.findByText(/4 duplicate row\(s\)/)).toBeInTheDocument();
    expect(screen.getByText("Column 'empty' is completely empty.")).toBeInTheDocument();
    expect(screen.getByText('37.5%')).toBeInTheDocument();
    const noteRow = screen.getByRole('row', { name: /note/ });
    expect(within(noteRow).getAllByText('n/a')).toHaveLength(2);
    expect(outliers).toHaveBeenLastCalledWith('d1', ['v'], expect.anything());

    await user.click(screen.getByRole('tab', { name: 'ads.csv' }));
    expect(await screen.findAllByText(/4 duplicate row/)).not.toHaveLength(0);
    expect(outliers).toHaveBeenLastCalledWith('d2', ['v'], expect.anything());
  });

  it('shows an empty state without datasets', async () => {
    mockWorkspaceApis();
    renderApp('/quality');
    expect(await screen.findByText(/no datasets to check/i)).toBeInTheDocument();
  });
});
