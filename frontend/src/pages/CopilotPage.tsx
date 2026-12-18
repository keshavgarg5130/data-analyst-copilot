import { Database } from 'lucide-react';
import { Link } from 'react-router-dom';

import { PageHeader } from '../components/ui/PageHeader';
import { AnalysisWorkspace } from '../features/copilot-chat/AnalysisWorkspace';
import { DatasetSelector } from '../features/datasets/DatasetSelector';
import { useWorkspace } from '../features/workspace/WorkspaceContext';
import { useSystemInfo } from '../hooks/useSystemInfo';

/**
 * AI Copilot: the phase 3 analysis workspace (sessions, tool activity, SQL runner). New
 * sessions start with the datasets selected in the workspace; each session's dataset
 * context can then be edited inside the Copilot.
 */
export function CopilotPage() {
  const { selectedDatasets, pinChart } = useWorkspace();
  const system = useSystemInfo();
  const aiDisabled = system.state.status === 'success' && !system.state.data.ai_enabled;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Copilot"
        description="Ask questions about your datasets. Answers come from validated, read-only queries over the datasets attached to each session."
        actions={<DatasetSelector />}
      />

      {aiDisabled ? (
        <p role="note" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">
          The AI provider is not configured. Set <code className="font-mono">GEMINI_API_KEY</code> in the backend environment to enable answers.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-4 py-2.5 text-xs text-slate-400" data-testid="copilot-context">
        <Database className="h-3.5 w-3.5 text-indigo-400" />
        {selectedDatasets.length > 0 ? (
          <span>
            New sessions start with {selectedDatasets.length} selected dataset{selectedDatasets.length === 1 ? '' : 's'}:{' '}
            <span className="text-slate-200">{selectedDatasets.map((d) => d.filename).join(', ')}</span>
          </span>
        ) : (
          <span>
            No datasets selected. <Link to="/datasets" className="text-indigo-300 hover:underline">Select datasets</Link> to attach them to new sessions automatically.
          </span>
        )}
      </div>

      <AnalysisWorkspace
        defaultDatasetIds={selectedDatasets.map((d) => d.id)}
        onPinChart={(datasetId, spec) => pinChart(datasetId, spec, 'copilot')}
      />
    </div>
  );
}
