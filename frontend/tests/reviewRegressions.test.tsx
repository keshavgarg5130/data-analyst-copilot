import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../src/App';
import { ApiClientError } from '../src/api/client';
import * as sessionsApi from '../src/api/sessions';
import type { AnalysisSession } from '../src/api/types';
import { MAX_SELECTED_DATASETS, WorkspaceProvider } from '../src/features/workspace/WorkspaceContext';
import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales'), makeDataset('d2', 'marketing'), makeDataset('d3', 'customers')];

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('review regressions', () => {
  it('serializes selection saves (latest wins) and asks only after the save completes', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: DATASETS });
    const gates: Array<ReturnType<typeof deferred>> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    apis.updateSelection.mockImplementation(async (_id, payload) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      inFlight -= 1;
      return { id: 's1', title: 't', created_at: '', updated_at: '', ...payload } as AnalysisSession;
    });
    const ask = vi.spyOn(sessionsApi, 'askQuestion').mockResolvedValue({
      answer: 'ok', model: 'm', dataset_ids: ['d1', 'd2', 'd3'], active_dataset_id: 'd1', sql: null, columns: null, rows: null, chart_spec: null,
    });
    renderApp('/datasets');
    const table = await screen.findByRole('table', { name: /workspace datasets/i });

    await user.click(within(table).getByRole('checkbox', { name: 'Select sales' }));
    await user.click(within(table).getByRole('checkbox', { name: 'Select marketing' }));
    await user.click(within(table).getByRole('checkbox', { name: 'Select customers' }));
    expect(apis.updateSelection).toHaveBeenCalledTimes(1); // later changes wait for the first
    gates[0]?.resolve();
    await waitFor(() => expect(apis.updateSelection).toHaveBeenCalledTimes(2));
    expect(apis.updateSelection).toHaveBeenLastCalledWith('s1', { dataset_ids: ['d1', 'd2', 'd3'], active_dataset_id: 'd1' });
    expect(maxInFlight).toBe(1);

    // Navigate to the Copilot and ask while the final save is still pending.
    await user.click(screen.getByRole('link', { name: /ai copilot/i }));
    const input = await screen.findByLabelText(/ask a question/i);
    await user.type(input, 'q{Enter}');
    expect(ask).not.toHaveBeenCalled();
    gates[1]?.resolve();
    await waitFor(() => expect(ask).toHaveBeenCalledWith('s1', 'q', ['d1', 'd2', 'd3']));
  });

  it('does not send the question when the selection cannot be saved', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({ datasets: DATASETS });
    apis.updateSelection.mockRejectedValue(new ApiClientError({ code: 'NETWORK_ERROR', message: 'down', statusCode: 0 }));
    const ask = vi.spyOn(sessionsApi, 'askQuestion');
    renderApp('/copilot');
    await user.click(await screen.findByRole('button', { expanded: false }));
    await user.click(within(screen.getByRole('group', { name: /dataset selection/i })).getByRole('checkbox', { name: /sales/i }));
    const input = screen.getByLabelText(/ask a question/i);
    await user.type(input, 'q{Enter}');
    expect(await screen.findByText(/SELECTION_NOT_SAVED/)).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();
  });

  it(`caps the selection at ${MAX_SELECTED_DATASETS} datasets with a notice`, async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 55 }, (_, i) => makeDataset(`id${i}`, `ds${i}`));
    const apis = mockWorkspaceApis({ datasets: many });
    renderApp('/datasets');
    const table = await screen.findByRole('table', { name: /workspace datasets/i });
    await user.click(within(table).getByRole('checkbox', { name: /select all datasets/i }));
    await waitFor(() => expect(apis.updateSelection).toHaveBeenCalled());
    const payload = apis.updateSelection.mock.calls.at(-1)?.[1];
    expect(payload?.dataset_ids).toHaveLength(MAX_SELECTED_DATASETS);
    expect(screen.getByText(/up to 50 datasets can be selected/i)).toBeInTheDocument();
  });

  it('creates only one session on first load under StrictMode', async () => {
    const apis = mockWorkspaceApis();
    window.localStorage.clear();
    render(
      <StrictMode>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <WorkspaceProvider>
            <AppRoutes />
          </WorkspaceProvider>
        </MemoryRouter>
      </StrictMode>,
    );
    await waitFor(() => expect(apis.createSession).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(apis.createSession).toHaveBeenCalledTimes(1);
  });
});
