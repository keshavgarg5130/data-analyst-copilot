import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ApiClientError } from '../src/api/client';
import { MAX_SELECTED_DATASETS } from '../src/features/workspace/WorkspaceContext';
import { makeDataset, mockWorkspaceApis, seedSelection, storedSelection } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales.csv'), makeDataset('d2', 'marketing.csv'), makeDataset('d3', 'customers.csv')];

async function openTable() {
  renderApp('/datasets');
  return screen.findByRole('table', { name: /workspace datasets/i });
}

describe('dataset selection', () => {
  it('selects, deselects, selects all and clears, persisting the selection', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS });
    const table = await openTable();

    await user.click(within(table).getByRole('checkbox', { name: 'Select sales.csv' }));
    await user.click(within(table).getByRole('checkbox', { name: 'Select marketing.csv' }));
    expect(storedSelection()).toEqual({ selectedIds: ['d1', 'd2'], activeId: 'd1' });

    await user.click(within(table).getByRole('checkbox', { name: 'Select sales.csv' }));
    expect(storedSelection()).toEqual({ selectedIds: ['d2'], activeId: 'd2' });

    await user.click(within(table).getByRole('checkbox', { name: /select all datasets/i }));
    expect(storedSelection()?.selectedIds).toEqual(['d1', 'd2', 'd3']);
    expect(screen.getByText(/3 available · 3 selected/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^clear selection$/i }));
    expect(storedSelection()).toEqual({ selectedIds: [], activeId: null });
  });

  it('sets the active dataset (adding it to the selection)', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS });
    seedSelection(['d1']);
    const table = await openTable();
    await user.click(within(table).getByRole('button', { name: 'Set customers.csv as active dataset' }));
    expect(storedSelection()).toEqual({ selectedIds: ['d1', 'd3'], activeId: 'd3' });
    expect(within(table).getByRole('button', { name: 'customers.csv is the active dataset' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores the persisted selection and drops datasets that no longer exist', async () => {
    mockWorkspaceApis({ datasets: DATASETS.slice(0, 2) });
    seedSelection(['d1', 'gone'], 'gone');
    await openTable();
    await waitFor(() => expect(screen.getByText(/2 available · 1 selected/)).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Select sales.csv' })).toBeChecked();
    expect(storedSelection()).toEqual({ selectedIds: ['d1'], activeId: 'd1' });
  });

  it(`caps the selection at ${MAX_SELECTED_DATASETS} datasets (the session limit) with a notice`, async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: Array.from({ length: 15 }, (_, i) => makeDataset(`id${i}`, `ds${i}.csv`)) });
    const table = await openTable();
    await user.click(within(table).getByRole('checkbox', { name: /select all datasets/i }));
    expect(storedSelection()?.selectedIds).toHaveLength(MAX_SELECTED_DATASETS);
    expect(screen.getByText(new RegExp(`up to ${MAX_SELECTED_DATASETS} datasets can be selected`, 'i'))).toBeInTheDocument();
  });

  it('ignores a corrupted stored selection', async () => {
    mockWorkspaceApis({ datasets: DATASETS });
    window.localStorage.setItem('dac.selection', '{"selectedIds": "nope"');
    await openTable();
    expect(await screen.findByText(/3 available · 0 selected/)).toBeInTheDocument();
  });

  it('shows dataset loading error with retry', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis();
    apis.listAllDatasets.mockRejectedValueOnce(new ApiClientError({ code: 'NETWORK_ERROR', message: 'down', statusCode: 0 }));
    renderApp('/datasets');
    expect(await screen.findByText(/could not load datasets/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByText(/no datasets yet/i)).toBeInTheDocument();
  });
});
