import { MessageSquareCode, Send } from 'lucide-react';

import { EmptyState } from '../../components/ui/EmptyState';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function AnalysisWorkspace() {
  return (
    <Panel
      title="Copilot Analysis Workspace"
      subtitle="Ask natural-language analytical questions and inspect validated DuckDB SQL"
      headerAction={<StatusBadge tone="neutral">Phase 3 Planned</StatusBadge>}
    >
      <div className="space-y-4">
        <EmptyState
          icon={<MessageSquareCode className="h-5 w-5" />}
          title="AI Orchestration Ready for Phase 3"
          description="Session history, provider-abstracted Gemini tool calling, and read-only SQL execution will connect here once datasets and AI orchestration are wired."
        />

        <form
          onSubmit={(event) => event.preventDefault()}
          className="flex flex-col gap-2 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3 sm:flex-row sm:items-center"
        >
          <label htmlFor="copilot-question-input" className="sr-only">
            Ask a question about your dataset
          </label>
          <input
            id="copilot-question-input"
            type="text"
            disabled
            value=""
            readOnly
            placeholder="Dataset required before asking questions (available in Phase 3)..."
            className="w-full bg-transparent px-2 py-1.5 text-xs text-slate-400 placeholder:text-slate-600 focus:outline-none disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled
            className="inline-flex shrink-0 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-500"
          >
            <Send className="h-3.5 w-3.5" />
            Ask Copilot
          </button>
        </form>
      </div>
    </Panel>
  );
}
