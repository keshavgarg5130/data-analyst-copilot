import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import * as datasetsApi from '../src/api/datasets';
import type { DatasetQuality } from '../src/api/types';
import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

function report(id: string, name: string): DatasetQuality {
  return {
    dataset_id: id,
    dataset_name: name,
    row_count: 6,
    column_count: 2,
    duplicate_row_count: 1,
    missing_cell_count: 3,
    missing_cell_pct: 25,
    columns: [
      { name: 'v', dtype: 'BIGINT', kind: 'numeric', null_count: 0, null_pct: 0, distinct_count: 5, outlier_count: 1, lower_bound: 7, upper_bound: 16 },
      { name: 'note', dtype: 'VARCHAR', kind: 'text', null_count: 3, null_pct: 50, distinct_count: 2, outlier_count: null, lower_bound: null, upper_bound: null },
    ],
    findings: [{ kind: 'duplicate_rows', severity: 'warning', column: null, count: 1, message: '1 row(s) are exact duplicates of another row.' }],
  };
}

describe('Data Quality page', () => {
  it('shows measured metrics and marks unsupported ones as n/a; switches datasets', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({
      datasets: [makeDataset('d1', 'sales'), makeDataset('d2', 'ads')],
      session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd1' },
    });
    const quality = vi.spyOn(datasetsApi, 'getDatasetQuality').mockImplementation(async (id) => report(id, id));
    renderApp('/quality');

    expect(await screen.findByText('1 row(s) are exact duplicates of another row.')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    const noteRow = screen.getByRole('row', { name: /note/ });
    expect(within(noteRow).getAllByText('n/a')).toHaveLength(2);
    expect(quality).toHaveBeenLastCalledWith('d1', expect.anything());

    await user.click(screen.getByRole('tab', { name: 'ads' }));
    expect(quality).toHaveBeenLastCalledWith('d2', expect.anything());
  });

  it('shows an empty state without datasets', async () => {
    mockWorkspaceApis();
    renderApp('/quality');
    expect(await screen.findByText(/no datasets to check/i)).toBeInTheDocument();
  });
});
