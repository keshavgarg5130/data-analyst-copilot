import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../../api/client';
import { datasetsApi } from '../../api/datasets';
import type { DatasetDetail, DatasetListResponse, DatasetSummary } from '../../api/types';
import { DatasetSection } from './DatasetSection';

const SAMPLE_SUMMARY: DatasetSummary = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  filename: 'sales.csv',
  file_size: 2048,
  row_count: 3,
  column_count: 2,
  created_at: '2026-12-17T18:00:00Z',
  updated_at: '2026-12-17T18:00:00Z',
};

const SAMPLE_DETAIL: DatasetDetail = {
  ...SAMPLE_SUMMARY,
  columns: [
    { name: 'region', dtype: 'object', semantic_type: 'categorical' },
    { name: 'amount', dtype: 'float64', semantic_type: 'numeric' },
  ],
  profile: {
    row_count: 3,
    column_count: 2,
    duplicate_row_count: 0,
    columns: [
      {
        name: 'region',
        dtype: 'object',
        semantic_type: 'categorical',
        missing_count: 0,
        missing_percentage: 0,
        unique_count: 2,
        date_like: false,
        numeric_stats: null,
        categorical_stats: {
          unique_count: 2,
          top_values: [
            { value: 'West', count: 2 },
            { value: 'East', count: 1 },
          ],
        },
      },
      {
        name: 'amount',
        dtype: 'float64',
        semantic_type: 'numeric',
        missing_count: 1,
        missing_percentage: 33.33,
        unique_count: 2,
        date_like: false,
        numeric_stats: {
          min: 10.5,
          max: 20,
          mean: 15.25,
          median: 15.25,
          std: 6.72,
        },
        categorical_stats: null,
      },
    ],
  },
};

function emptyList(): DatasetListResponse {
  return { items: [], total: 0, limit: 20, offset: 0 };
}

function singleItemList(): DatasetListResponse {
  return { items: [SAMPLE_SUMMARY], total: 1, limit: 20, offset: 0 };
}

describe('DatasetSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a loading state and then renders uploaded datasets', async () => {
    let resolveList!: (value: DatasetListResponse) => void;
    vi.spyOn(datasetsApi, 'list').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );

    render(<DatasetSection />);

    expect(screen.getByText(/loading datasets/i)).toBeInTheDocument();

    await act(async () => {
      resolveList(singleItemList());
    });

    expect(
      await screen.findByRole('button', { name: /view profile for sales\.csv/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('3 rows')).toBeInTheDocument();
    expect(screen.getByText('2 columns')).toBeInTheDocument();
    expect(screen.getByText(/uploaded/i)).toBeInTheDocument();
  });

  it('renders the empty state when no datasets exist', async () => {
    vi.spyOn(datasetsApi, 'list').mockResolvedValue(emptyList());

    render(<DatasetSection />);

    expect(await screen.findByText(/no datasets uploaded yet/i)).toBeInTheDocument();
  });

  it('renders an error state and retries loading datasets', async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(datasetsApi, 'list')
      .mockRejectedValueOnce(
        new ApiClientError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the backend API server.',
          statusCode: 0,
        }),
      )
      .mockResolvedValueOnce(singleItemList());

    render(<DatasetSection />);

    expect(await screen.findByText(/failed to load datasets/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(
      await screen.findByRole('button', { name: /view profile for sales\.csv/i }),
    ).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('uploads a CSV file with loading feedback and displays the new profile', async () => {
    const user = userEvent.setup();
    vi.spyOn(datasetsApi, 'list')
      .mockResolvedValueOnce(emptyList())
      .mockResolvedValue(singleItemList());

    let resolveUpload!: (value: DatasetDetail) => void;
    const uploadSpy = vi.spyOn(datasetsApi, 'upload').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        }),
    );

    render(<DatasetSection />);
    expect(await screen.findByText(/no datasets uploaded yet/i)).toBeInTheDocument();

    const file = new File(['region,amount\nWest,10.5\n'], 'sales.csv', { type: 'text/csv' });
    await user.upload(screen.getByLabelText(/csv file/i), file);
    await user.click(screen.getByRole('button', { name: /upload csv/i }));

    expect(uploadSpy).toHaveBeenCalledWith(file);
    expect(screen.getByRole('button', { name: /uploading/i })).toBeDisabled();
    expect(screen.getByText(/uploading and profiling sales\.csv/i)).toBeInTheDocument();

    await act(async () => {
      resolveUpload(SAMPLE_DETAIL);
    });

    expect(
      await screen.findByText(/uploaded and profiled successfully/i),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /view profile for sales\.csv/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Dataset Profile')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'region' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /mean 15\.25/i })).toBeInTheDocument();
    expect(screen.getByText(/33\.33%/)).toBeInTheDocument();
  });

  it('shows an error banner when an upload fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(datasetsApi, 'list').mockResolvedValue(emptyList());
    vi.spyOn(datasetsApi, 'upload').mockRejectedValue(
      new ApiClientError({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        message: 'Only CSV files are supported.',
        statusCode: 415,
      }),
    );

    render(<DatasetSection />);
    expect(await screen.findByText(/no datasets uploaded yet/i)).toBeInTheDocument();

    const file = new File(['not,a,csv'], 'sales.csv', { type: 'text/csv' });
    await user.upload(screen.getByLabelText(/csv file/i), file);
    await user.click(screen.getByRole('button', { name: /upload csv/i }));

    expect(await screen.findByText(/upload failed/i)).toBeInTheDocument();
    expect(screen.getByText(/only csv files are supported/i)).toBeInTheDocument();
    expect(screen.getByText(/unsupported_media_type/i)).toBeInTheDocument();
  });

  it('selects a dataset and displays its profile', async () => {
    const user = userEvent.setup();
    vi.spyOn(datasetsApi, 'list').mockResolvedValue(singleItemList());
    const getSpy = vi.spyOn(datasetsApi, 'get').mockResolvedValue(SAMPLE_DETAIL);

    render(<DatasetSection />);

    const datasetButton = await screen.findByRole('button', {
      name: /view profile for sales\.csv/i,
    });
    await user.click(datasetButton);

    expect(getSpy).toHaveBeenCalledWith(SAMPLE_SUMMARY.id, expect.anything());
    expect(await screen.findByText('Dataset Profile')).toBeInTheDocument();
    expect(screen.getByText('region')).toBeInTheDocument();
    expect(screen.getByText('amount')).toBeInTheDocument();
    expect(screen.getByText(/top: west \(2\), east \(1\)/i)).toBeInTheDocument();
  });

  it('requires confirmation before deleting a dataset', async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(datasetsApi, 'list')
      .mockResolvedValueOnce(singleItemList())
      .mockResolvedValue(emptyList());
    const deleteSpy = vi.spyOn(datasetsApi, 'delete').mockResolvedValue(undefined);

    render(<DatasetSection />);

    const deleteButton = await screen.findByRole('button', { name: /delete sales\.csv/i });
    await user.click(deleteButton);
    expect(deleteSpy).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(deleteSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /delete sales\.csv/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete sales\.csv/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(SAMPLE_SUMMARY.id);
    });
    expect(await screen.findByText(/no datasets uploaded yet/i)).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });
});
