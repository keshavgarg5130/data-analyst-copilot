import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import { datasetsApi } from '../src/api/datasets';
import { makeDataset, mockWorkspaceApis, seedSelection } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales.csv')];

describe('dataset sample preview', () => {
  it('shows sample rows from the backend for the active dataset', async () => {
    mockWorkspaceApis({ datasets: DATASETS });
    const sample = vi.spyOn(datasetsApi, 'sample').mockResolvedValue({
      dataset_id: 'd1',
      columns: ['order_id', 'channel'],
      rows: [
        { order_id: 1, channel: 'Online' },
        { order_id: 2, channel: 'Retail' },
      ],
      row_count: 2,
      truncated: false,
    });
    seedSelection(['d1']);
    renderApp('/datasets');

    expect(await screen.findByText(/sample rows \(first 2\)/i)).toBeInTheDocument();
    expect(screen.getByText('Retail')).toBeInTheDocument();
    expect(sample).toHaveBeenCalledWith('d1', 10, expect.anything());
  });

  it('shows an error with retry when the sample cannot be loaded', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis({ datasets: DATASETS });
    const sample = vi
      .spyOn(datasetsApi, 'sample')
      .mockRejectedValueOnce(new ApiClientError({ code: 'QUERY_TIMEOUT', message: 'Timed out.', statusCode: 504 }))
      .mockResolvedValueOnce({ dataset_id: 'd1', columns: [], rows: [], row_count: 0, truncated: false });
    seedSelection(['d1']);
    renderApp('/datasets');

    expect(await screen.findByText('Sample rows unavailable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText(/no rows to preview/i)).toBeInTheDocument();
    expect(sample).toHaveBeenCalledTimes(2);
  });
});
