import { FileSpreadsheet, Lock } from 'lucide-react';

import { EmptyState } from '../../components/ui/EmptyState';
import { Panel } from '../../components/ui/Panel';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function DatasetSection() {
  return (
    <Panel
      title="Datasets"
      subtitle="Upload CSV or Parquet tables for DuckDB indexing and Pandas profiling"
      headerAction={<StatusBadge tone="neutral">Phase 2 Planned</StatusBadge>}
    >
      <EmptyState
        icon={<FileSpreadsheet className="h-5 w-5" />}
        title="No datasets registered yet"
        description="Dataset upload, schema inspection, and automatic profiling will be enabled once Phase 2 ingestion endpoints are implemented."
        action={
          <button
            type="button"
            disabled
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-500"
          >
            <Lock className="h-3.5 w-3.5" />
            Upload Dataset (Phase 2)
          </button>
        }
      />
    </Panel>
  );
}
