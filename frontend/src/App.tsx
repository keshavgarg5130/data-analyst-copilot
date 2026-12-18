import { Route, Routes } from 'react-router-dom';

import { AppShell } from './features/layout/AppShell';
import { WorkspaceProvider } from './features/workspace/WorkspaceContext';
import { ChartsPage } from './pages/ChartsPage';
import { CopilotPage } from './pages/CopilotPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { OverviewPage } from './pages/OverviewPage';
import { QualityPage } from './pages/QualityPage';
import { SettingsPage } from './pages/SettingsPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        <Route path="copilot" element={<CopilotPage />} />
        <Route path="datasets" element={<DatasetsPage />} />
        <Route path="charts" element={<ChartsPage />} />
        <Route path="quality" element={<QualityPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <WorkspaceProvider>
      <AppRoutes />
    </WorkspaceProvider>
  );
}

export default App;
