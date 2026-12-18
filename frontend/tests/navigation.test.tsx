import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { makeDataset, mockWorkspaceApis } from './fixtures';
import { renderApp } from './renderApp';

const ROUTES: Array<[string, RegExp]> = [
  ['/', /^overview$/i],
  ['/copilot', /^ai copilot$/i],
  ['/datasets', /^datasets$/i],
  ['/charts', /^charts & analytics$/i],
  ['/quality', /^data quality$/i],
  ['/settings', /^settings$/i],
];

describe('routing and navigation', () => {
  it.each(ROUTES)('renders %s directly (deep link / refresh) with the active nav item', async (route, heading) => {
    mockWorkspaceApis();
    renderApp(route);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: /primary navigation/i });
    const current = within(nav).getByRole('link', { current: 'page' });
    expect(current).toHaveAccessibleName(heading);
  });

  it('navigates between pages via the sidebar and keeps dataset selection', async () => {
    const user = userEvent.setup();
    const apis = mockWorkspaceApis({
      datasets: [makeDataset('d1', 'sales'), makeDataset('d2', 'marketing')],
      session: { dataset_ids: ['d1', 'd2'], active_dataset_id: 'd2' },
    });
    renderApp('/');
    const nav = screen.getByRole('navigation', { name: /primary navigation/i });

    await user.click(within(nav).getByRole('link', { name: /ai copilot/i }));
    expect(await screen.findByRole('heading', { level: 1, name: /ai copilot/i })).toBeInTheDocument();
    const context = await screen.findByRole('list', { name: /selected datasets/i });
    expect(within(context).getByText('sales')).toBeInTheDocument();
    expect(within(context).getByText('marketing')).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: /charts & analytics/i }));
    await waitFor(() => expect(screen.getByTestId('analysis-context')).toHaveTextContent(/2\s*datasets/));
    expect(screen.getByTestId('analysis-context')).toHaveTextContent(/Active:\s*marketing/);
    expect(apis.updateSelection).not.toHaveBeenCalled();
  });

  it('shows a not-found page for unknown routes', async () => {
    mockWorkspaceApis();
    renderApp('/nope');
    expect(await screen.findByText(/page not found/i)).toBeInTheDocument();
  });

  it('shows empty-state overview with real (zero) totals when no datasets exist', async () => {
    mockWorkspaceApis();
    renderApp('/');
    expect(await screen.findByText(/your workspace is empty/i)).toBeInTheDocument();
    expect(screen.getByText('Datasets', { selector: 'span' }).closest('div')?.parentElement).toHaveTextContent('0');
  });
});
