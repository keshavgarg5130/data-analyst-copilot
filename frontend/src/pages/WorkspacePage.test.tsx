import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../api/client';
import { datasetsApi } from '../api/datasets';
import * as healthApi from '../api/health';
import { sessionsApi } from '../api/sessions';
import { WorkspacePage } from './WorkspacePage';

describe('WorkspacePage', () => {
  beforeEach(() => {
    vi.spyOn(datasetsApi, 'list').mockResolvedValue({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    });
    vi.spyOn(sessionsApi, 'list').mockResolvedValue({
      items: [],
      total: 0,
      limit: 50,
      offset: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders loading state then connected backend status and core layout sections', async () => {
    let resolveHealth!: (value: {
      status: string;
      service: string;
      version: string;
      environment: string;
      database: string;
    }) => void;

    vi.spyOn(healthApi, 'fetchBackendHealth').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveHealth = resolve;
        }),
    );

    render(<WorkspacePage />);

    expect(screen.getByText(/checking api/i)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(await screen.findByText(/no datasets uploaded yet/i)).toBeInTheDocument();
    expect(await screen.findByText(/no sessions yet/i)).toBeInTheDocument();
    expect(screen.getByText(/start a new analysis session/i)).toBeInTheDocument();

    resolveHealth({
      status: 'ok',
      service: 'Data Analyst Copilot API',
      version: '0.1.0',
      environment: 'development',
      database: 'ok',
    });

    await waitFor(() => {
      expect(screen.getByText(/api connected · v0\.1\.0 · db ok/i)).toBeInTheDocument();
    });
  });

  it('renders error banner and retries backend health check', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(healthApi, 'fetchBackendHealth')
      .mockRejectedValueOnce(
        new ApiClientError({
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the backend API server.',
          statusCode: 0,
        }),
      )
      .mockResolvedValueOnce({
        status: 'ok',
        service: 'Data Analyst Copilot API',
        version: '0.1.0',
        environment: 'development',
        database: 'ok',
      });

    render(<WorkspacePage />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/api disconnected/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText(/api connected · v0\.1\.0 · db ok/i)).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
