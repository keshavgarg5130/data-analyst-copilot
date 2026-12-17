import { Activity, Database, LayoutDashboard, MessageSquareText, Sparkles } from 'lucide-react';

export type WorkspaceSection = 'workspace' | 'datasets' | 'sessions';

interface SidebarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'workspace',
    label: 'Analysis Workspace',
    description: 'Overview, datasets & Copilot',
    icon: LayoutDashboard,
  },
  {
    id: 'datasets',
    label: 'Datasets',
    description: 'Upload & profile CSV',
    icon: Database,
  },
  {
    id: 'sessions',
    label: 'Copilot Chat',
    description: 'Ask questions & run read-only SQL',
    icon: MessageSquareText,
  },
];

export function Sidebar({ activeSection, onSelectSection }: SidebarProps) {
  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-800/80 bg-slate-950/90 lg:w-68 lg:border-r lg:border-b-0">
      <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-tight text-slate-100">
            Data Analyst Copilot
          </p>
          <p className="text-[11px] text-slate-400">DuckDB · FastAPI · Gemini</p>
        </div>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                isActive
                  ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="text-xs font-semibold">{item.label}</p>
                <p className="text-[11px] text-slate-500">{item.description}</p>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Activity className="h-3.5 w-3.5 text-indigo-400" />
            <span>Analysis Workspace Active</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            CSV ingestion, profiling, persistent Copilot sessions, and read-only DuckDB SQL are
            available. Gemini runs only on the FastAPI backend.
          </p>
        </div>
      </div>
    </aside>
  );
}
