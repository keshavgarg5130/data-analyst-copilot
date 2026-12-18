import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { AppRoutes } from '../src/App';
import { WorkspaceProvider } from '../src/features/workspace/WorkspaceContext';

export function renderApp(route = '/') {
  return render(
    <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <WorkspaceProvider>
        <AppRoutes />
      </WorkspaceProvider>
    </MemoryRouter>,
  );
}
