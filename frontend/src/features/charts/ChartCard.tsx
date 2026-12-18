import { Download, Maximize2, Pin, PinOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { ChartData } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { downloadText, slugify, toCsv } from '../../utils/format';
import { ChartRenderer, chartRows } from './ChartRenderer';

interface ChartCardProps {
  chart: ChartData;
  datasetName: string;
  rationale?: string;
  onPin?: () => void;
  onUnpin?: () => void;
  badge?: ReactNode;
}

const TYPE_LABEL: Record<string, string> = { bar: 'Bar', line: 'Line', pie: 'Pie', scatter: 'Scatter', histogram: 'Histogram' };

export function ChartCard({ chart, datasetName, rationale, onPin, onUnpin, badge }: ChartCardProps) {
  const title = chart.title ?? 'Chart';
  const [expanded, setExpanded] = useState(false);
  const { headers, rows } = chartRows(chart);

  const download = () => downloadText(`${slugify(title)}.csv`, toCsv(headers, rows));

  const actions = (
    <div className="flex items-center gap-0.5">
      {onPin ? <Button size="sm" variant="ghost" aria-label={`Pin ${title}`} title="Pin to dashboard" onClick={onPin} icon={<Pin className="h-3.5 w-3.5" />} /> : null}
      {onUnpin ? <Button size="sm" variant="ghost" aria-label={`Unpin ${title}`} title="Remove from dashboard" onClick={onUnpin} icon={<PinOff className="h-3.5 w-3.5" />} /> : null}
      <Button size="sm" variant="ghost" aria-label={`Download data for ${title}`} title="Download CSV" onClick={download} disabled={rows.length === 0} icon={<Download className="h-3.5 w-3.5" />} />
      <Button size="sm" variant="ghost" aria-label={`Expand ${title}`} title="Expand" onClick={() => setExpanded(true)} icon={<Maximize2 className="h-3.5 w-3.5" />} />
    </div>
  );

  return (
    <article className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60" aria-label={title}>
      <header className="flex items-start justify-between gap-2 px-4 pt-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-100">{title}</h3>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {TYPE_LABEL[chart.chart_type] ?? chart.chart_type} · Source: <span className="text-slate-400">{datasetName}</span>
          </p>
        </div>
        {actions}
      </header>
      <div className="px-2 pb-2 pt-3">
        <ChartRenderer chart={chart} />
      </div>
      {chart.truncated || badge ? (
        <footer className="flex items-center gap-2 border-t border-slate-800 px-4 py-2 text-xs text-slate-500">
          {badge}
          {chart.truncated ? <span>Showing the first {rows.length} groups/points only.</span> : null}
        </footer>
      ) : null}

      {expanded ? (
        <Modal title={title} onClose={() => setExpanded(false)} size="xl" footer={<Button onClick={download} icon={<Download className="h-4 w-4" />}>Download CSV</Button>}>
          <p className="mb-3 text-xs text-slate-400">
            Source: {datasetName}
            {rationale ? ` · ${rationale}` : ''}
          </p>
          <ChartRenderer chart={chart} height={420} />
          <div className="mt-4 max-h-60 overflow-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900 text-slate-400">
                <tr>
                  {headers.map((h) => (
                    <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono text-slate-300">
                {rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((cell, j) => (
                      <td key={j} className="px-3 py-1.5">{String(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      ) : null}
    </article>
  );
}
