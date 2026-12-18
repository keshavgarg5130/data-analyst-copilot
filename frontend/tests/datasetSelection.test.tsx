import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales'), makeDataset('d2', 'marketing'), makeDataset('d3', 'customers')];

async function openTable() {
  renderApp('/datasets');
  return screen.findByRole('table', { name: /workspace datasets/i });
}

describe('dataset selection', () => {
  it('selects, deselects, selects all and clears, syncing IDs to the session', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: DATASETS });
    const table = await openTable();

    await user.click(within(table).getByRole('checkbox', { name: 'Select sales' }));
    await user.click(within(table).getByRole('checkbox', { name: 'Select marketing' }));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', {
      dataset_ids: ['d1', 'd2'],
      active_dataset_id: 'd1',
    });

    await user.click(within(table).getByRole('checkbox', { name: 'Select sales' }));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', {
      dataset_ids: ['d2'],
      active_dataset_id: 'd2',
    });

    await user.click(within(table).getByRole('checkbox', { name: /select all datasets/i }));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', {
      dataset_ids: ['d1', 'd2', 'd3'],
      active_dataset_id: 'd2',
    });
    expect(screen.getByText(/3 available · 3 selected/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^clear selection$/i }));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', { dataset_ids: [], active_dataset_id: null });
  });

  it('sets the active dataset (adding it to the selection)', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: DATASETS, session: { dataset_ids: ['d1'], active_dataset_id: 'd1' } });
    const table = await openTable();
    await user.click(within(table).getByRole('button', { name: 'Set customers as active dataset' }));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', {
      dataset_ids: ['d1', 'd3'],
      active_dataset_id: 'd3',
    });
    expect(within(table).getByRole('button', { name: 'customers is the active dataset' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores the persisted selection and drops datasets that no longer exist', async () => {
    mockWorkspaceApis({
      datasets: DATASETS.slice(0, 2),
      session: { dataset_ids: ['d1', 'deleted'], active_dataset_id: 'deleted' },
    });
    await openTable();
    await waitFor(() => expect(screen.getByText(/2 available · 1 selected/)).toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Select sales' })).toBeChecked();
  });

  it('creates a new session when the stored one is gone', async () => {
    const apis = mockWorkspaceApis({ datasets: DATASETS });
    const { ApiClientError } = await import('../src/api/client');
    apis.getSession.mockRejectedValueOnce(new ApiClientError({ code: 'SESSION_NOT_FOUND', message: 'x', statusCode: 404 }));
    await openTable();
    await waitFor(() => expect(apis.createSession).toHaveBeenCalledTimes(1));
  });

  it('shows dataset loading error with retry', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis();
    const { ApiClientError } = await import('../src/api/client');
    apis.listDatasets.mockRejectedValueOnce(new ApiClientError({ code: 'NETWORK_ERROR', message: 'down', statusCode: 0 }));
    renderApp('/datasets');
    expect(await screen.findByText(/could not load datasets/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^retry$/i }));
    expect(await screen.findByText(/no datasets yet/i)).toBeInTheDocument();
  });
});
