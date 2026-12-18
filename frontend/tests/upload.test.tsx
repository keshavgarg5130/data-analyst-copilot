import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../src/api/client';
import * as workspaceApi from '../src/api/workspace';
import { makeDetail, mockWorkspaceApis, storedSelection } from './fixtures';
import { renderApp } from './renderApp';

const csv = (name: string) => new File(['a,b\n1,2\n'], name, { type: 'text/csv' });

describe('multi-file CSV upload', () => {
  it('uploads several files in one selection with separate success and failure lists', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis();
    const upload = vi.spyOn(workspaceApi, 'uploadDatasetWithProgress').mockImplementation(async (file, onProgress) => {
      onProgress?.(0.5);
      if (file.name === 'bad.csv') {
        throw new ApiClientError({ code: 'INVALID_DATASET_FILE', message: 'The file could not be parsed as CSV.', statusCode: 422 });
      }
      return makeDetail(`id-${file.name}`, file.name);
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
    expect(within(table).getByRole('checkbox', { name: 'Select a.csv' })).toBeChecked();
    expect(within(table).getByRole('checkbox', { name: 'Select b.csv' })).toBeChecked();
    expect(storedSelection()?.selectedIds.sort()).toEqual(['id-a.csv', 'id-b.csv']);
  });

  it('retries a failed upload', async () => {
    const user = userEvent.setup();
    mockWorkspaceApis();
    const upload = vi
      .spyOn(workspaceApi, 'uploadDatasetWithProgress')
      .mockRejectedValueOnce(new ApiClientError({ code: 'NETWORK_ERROR', message: 'Unable to reach the backend API server.', statusCode: 0 }))
      .mockResolvedValueOnce(makeDetail('x', 'x.csv'));
    renderApp('/datasets');

    await user.upload(screen.getByLabelText(/choose csv files/i), csv('x.csv'));
    const failed = await screen.findByRole('region', { name: /failed uploads/i });
    await user.click(within(failed).getByRole('button', { name: /retry/i }));
    const ok = await screen.findByRole('region', { name: /successful uploads/i });
    expect(within(ok).getByText('x.csv')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('rejects non-CSV and oversized files client-side without calling the API', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mockWorkspaceApis({ system: { max_upload_mb: 1 } });
    const upload = vi.spyOn(workspaceApi, 'uploadDatasetWithProgress');
    renderApp('/datasets');
    const big = new File([new Uint8Array(2 * 1024 * 1024)], 'big.csv', { type: 'text/csv' });
    await waitFor(() => expect(screen.getByText(/up to 1 MB each/i)).toBeInTheDocument());
    await user.upload(screen.getByLabelText(/choose csv files/i), [new File(['x'], 'notes.txt'), big]);
    const failed = await screen.findByRole('region', { name: /failed uploads/i });
    expect(within(failed).getByText(/only \.csv files/i)).toBeInTheDocument();
    expect(within(failed).getByText(/exceeds the 1 MB upload limit/i)).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });
});
