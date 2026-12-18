import { Sparkles } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { useSystemInfo } from '../../hooks/useSystemInfo';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { NAV_ITEMS } from './navigation';

interface SidebarProps {
  open: boolean;
  onNavigate: () => void;
}

export function Sidebar({ open, onNavigate }: SidebarProps) {
  const { selectedIds, datasets } = useWorkspace();
  const system = useSystemInfo();
  const total = datasets.status === 'success' ? datasets.data.length : null;

  return (
    <aside
      className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-64 flex-col border-r border-slate-800 bg-slate-950 lg:static lg:flex`}
    >
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-800 px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-500/15 text-indigo-300">
          <Sparkles className="h-4 w-4" />
        </div>
        <span className="text-sm font-semibold text-slate-100">Data Analyst Copilot</span>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-0.5 p-2">
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors ${
                isActive
                  ? 'bg-slate-800/80 font-medium text-slate-50'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-3 border-t border-slate-800 p-4 text-xs text-slate-400">
        <div>
          <p className="font-medium text-slate-300">Analysis context</p>
          <p className="mt-1">
            {selectedIds.length} of {total ?? '—'} dataset{total === 1 ? '' : 's'} selected
          </p>
        </div>
        {system.state.status === 'success' ? (
          <div className="flex items-center gap-2" data-testid="ai-status">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${system.state.data.ai_enabled ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            <span className="truncate">
              {system.state.data.ai_enabled ? system.state.data.llm_model : 'AI not configured'}
            </span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
