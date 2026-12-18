import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import * as datasetsApi from '../src/api/datasets';
import type { DatasetDetail } from '../src/api/types';
import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

function detail(id: string, name: string): DatasetDetail {
  return { ...makeDataset(id, name), columns: [], sample_rows: [] };
}

const csv = (name: string) => new File(['a,b\n1,2\n'], name, { type: 'text/csv' });

describe('multi-file CSV upload', () => {
  it('uploads several files in one selection with separate success and failure lists', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis();
    vi.spyOn(datasetsApi, 'getDataset').mockResolvedValue(detail('a', 'a'));
    const upload = vi.spyOn(datasetsApi, 'uploadDataset').mockImplementation(async (file, onProgress) => {
      onProgress?.(0.5);
      if (file.name === 'bad.csv') {
        throw new ApiClientError({ code: 'INVALID_DATASET_FILE', message: 'The file could not be parsed as CSV.', statusCode: 422 });
      }
      return detail(file.name, file.name.replace('.csv', ''));
    });
    renderApp('/datasets');

    await user.upload(screen.getByLabelText(/choose csv files/i), [csv('a.csv'), csv('bad.csv'), csv('b.csv')]);

    const uploaded = await screen.findByRole('region', { name: /successful uploads/i });
    await waitFor(() => expect(within(uploaded).getAllByTestId('upload-item')).toHaveLength(2));
    const failed = screen.getByRole('region', { name: /failed uploads/i });
    expect(within(failed).getByText('bad.csv')).toBeInTheDocument();
    expect(within(failed).getByText(/could not be parsed/i)).toBeInTheDocument();
    expect(upload).toHaveBeenCalledTimes(3);
    expect(screen.getByText(/2 uploaded · 1 failed · 0 in progress/)).toBeInTheDocument();

    // Successful uploads are listed and auto-selected even though another file failed.
    const table = screen.getByRole('table', { name: /workspace datasets/i });
    expect(within(table).getByRole('checkbox', { name: 'Select a' })).toBeChecked();
    expect(within(table).getByRole('checkbox', { name: 'Select b' })).toBeChecked();
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', expect.objectContaining({ dataset_ids: ['a.csv', 'b.csv'] }));
  });

  it('retries a failed upload', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis();
    vi.spyOn(datasetsApi, 'getDataset').mockResolvedValue(detail('x', 'x'));
    const upload = vi
      .spyOn(datasetsApi, 'uploadDataset')
      .mockRejectedValueOnce(new ApiClientError({ code: 'NETWORK_ERROR', message: 'Unable to reach the backend API server.', statusCode: 0 }))
      .mockResolvedValueOnce(detail('x', 'x'));
    renderApp('/datasets');

    await user.upload(screen.getByLabelText(/choose csv files/i), csv('x.csv'));
    const failed = await screen.findByRole('region', { name: /failed uploads/i });
    await user.click(within(failed).getByRole('button', { name: /retry/i }));
    const ok = await screen.findByRole('region', { name: /successful uploads/i });
    expect(within(ok).getByText('x.csv')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('rejects non-CSV files client-side without calling the API', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mockWorkspaceApis();
    const upload = vi.spyOn(datasetsApi, 'uploadDataset');
    renderApp('/datasets');
    await user.upload(screen.getByLabelText(/choose csv files/i), new File(['x'], 'notes.txt'));
    const failed = await screen.findByRole('region', { name: /failed uploads/i });
    expect(within(failed).getByText(/only \.csv files/i)).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });
});
