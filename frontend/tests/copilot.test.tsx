import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { makeDataset, mockWorkspaceApis, seedSelection } from './fixtures';
import { renderApp } from './renderApp';

const DATASETS = [makeDataset('d1', 'sales.csv'), makeDataset('d2', 'marketing.csv'), makeDataset('d3', 'other.csv')];

async function createSession(title: string) {
  const user = userEvent.setup();
  const input = await screen.findByLabelText(/new session title/i);
  await user.type(input, title);
  await user.click(screen.getByRole('button', { name: /^new$/i }));
}

describe('AI Copilot page', () => {
  it('starts new sessions with every dataset selected in the workspace', async () => {
    const apis = mockWorkspaceApis({ datasets: DATASETS });
    seedSelection(['d1', 'd2'], 'd2');
    renderApp('/copilot');
    await waitFor(() => expect(screen.getByTestId('copilot-context')).toHaveTextContent('sales.csv, marketing.csv'));

    await createSession('Cross-file review');
    await waitFor(() =>
      expect(apis.createSession).toHaveBeenCalledWith({ title: 'Cross-file review', dataset_ids: ['d1', 'd2'] }),
    );
    expect(await screen.findByRole('checkbox', { name: /sales\.csv/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /marketing\.csv/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /other\.csv/i })).not.toBeChecked();
  });

  it('keeps the original default (single dataset) when nothing is selected', async () => {
    const apis = mockWorkspaceApis({ datasets: [makeDataset('d1', 'sales.csv')] });
    renderApp('/copilot');
    expect(await screen.findByText(/no datasets selected/i)).toBeInTheDocument();
    await createSession('Solo');
    await waitFor(() => expect(apis.createSession).toHaveBeenCalledWith({ title: 'Solo', dataset_ids: ['d1'] }));
  });

  it('warns when the AI provider is not configured', async () => {
    mockWorkspaceApis({ datasets: DATASETS, system: { ai_enabled: false } });
    renderApp('/copilot');
    expect(await screen.findByRole('note')).toHaveTextContent(/GEMINI_API_KEY/);
  });

  it('shows no provider warning when AI is enabled', async () => {
    const apis = mockWorkspaceApis({ datasets: DATASETS, system: { ai_enabled: true } });
    renderApp('/copilot');
    await waitFor(() => expect(apis.system).toHaveBeenCalled());
    await screen.findByLabelText(/new session title/i);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
