import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { ChartData } from '../../api/types';
import { formatCompact, round } from '../../utils/format';

export const SERIES_COLORS = ['#818cf8', '#34d399', '#fbbf24', '#f472b6', '#38bdf8', '#a78bfa', '#fb923c', '#94a3b8'];

const AXIS = { stroke: '#64748b', fontSize: 11, tickLine: false } as const;
const GRID = <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />;
const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, fontSize: 12 },
  labelStyle: { color: '#e2e8f0' },
  itemStyle: { color: '#cbd5e1' },
};

interface CategoricalPoint {
  label: string;
  value: number;
}

interface XYPoint {
  x: number;
  y: number;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Drop malformed points so invalid backend payloads can never crash rendering. */
export function sanitizeChart(chart: ChartData): { categorical: CategoricalPoint[]; xy: XYPoint[] } {
  const data = (Array.isArray(chart.data) ? chart.data : []).filter((p) => typeof p === 'object' && p !== null);
  if (chart.chart_type === 'scatter') {
    return {
      categorical: [],
      xy: data.filter((p) => p && isFiniteNumber(p.x) && isFiniteNumber(p.y)) as XYPoint[],
    };
  }
  return {
    categorical: data
      .filter((p) => p && isFiniteNumber(p.y) && p.x !== null && p.x !== undefined)
      .map((p) => ({ label: String(p.x), value: p.y as number })),
    xy: [],
  };
}

const tick = (v: unknown) => (isFiniteNumber(v) ? formatCompact(v) : String(v));
const fmtValue = (v: unknown) => (isFiniteNumber(v) ? round(v, 4).toLocaleString() : String(v));

interface ChartRendererProps {
  chart: ChartData;
  height?: number;
}

export function ChartRenderer({ chart, height = 260 }: ChartRendererProps) {
  const { categorical, xy } = sanitizeChart(chart);
  const empty = chart.chart_type === 'scatter' ? xy.length === 0 : categorical.length === 0;

  if (empty) {
    return (
      <div style={{ height }} className="flex flex-col items-center justify-center text-center text-sm text-slate-500">
        <BarChart3 className="mb-2 h-5 w-5" />
        No plottable data for this chart.
      </div>
    );
  }

  const xLabel = { value: chart.x_label ?? undefined, position: 'insideBottom', offset: -4, fill: '#64748b', fontSize: 11 } as const;
  const yLabel = { value: chart.y_label ?? undefined, angle: -90, position: 'insideLeft', fill: '#64748b', fontSize: 11, style: { textAnchor: 'middle' } } as const;
  const margin = { top: 8, right: 12, left: 8, bottom: 16 };

  let body: JSX.Element;
  switch (chart.chart_type) {
    case 'line':
      body = (
        <LineChart data={categorical} margin={margin}>
          {GRID}
          <XAxis dataKey="label" {...AXIS} label={xLabel} minTickGap={16} />
          <YAxis {...AXIS} tickFormatter={tick} label={yLabel} width={64} />
          <Tooltip {...TOOLTIP_STYLE} formatter={fmtValue} />
          <Line type="monotone" dataKey="value" name={chart.y_label ?? undefined} stroke={SERIES_COLORS[0]} strokeWidth={2} dot={categorical.length <= 40} isAnimationActive={false} />
        </LineChart>
      );
      break;
    case 'pie':
      body = (
        <PieChart>
          <Tooltip {...TOOLTIP_STYLE} formatter={fmtValue} />
          <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
          <Pie data={categorical} dataKey="value" nameKey="label" innerRadius="45%" outerRadius="75%" paddingAngle={1} isAnimationActive={false}>
            {categorical.map((p, i) => (
              <Cell key={p.label} fill={SERIES_COLORS[i % SERIES_COLORS.length]} stroke="#0f172a" />
            ))}
          </Pie>
        </PieChart>
      );
      break;
    case 'scatter':
      body = (
        <ScatterChart margin={margin}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis type="number" dataKey="x" name={chart.x_label ?? undefined} {...AXIS} tickFormatter={tick} label={xLabel} />
          <YAxis type="number" dataKey="y" name={chart.y_label ?? undefined} {...AXIS} tickFormatter={tick} label={yLabel} width={64} />
          <Tooltip {...TOOLTIP_STYLE} formatter={fmtValue} cursor={{ strokeDasharray: '3 3' }} />
          <Scatter data={xy} fill={SERIES_COLORS[0]} fillOpacity={0.7} isAnimationActive={false} />
        </ScatterChart>
      );
      break;
    case 'histogram':
    case 'bar':
    default:
      body = (
        <BarChart data={categorical} margin={margin} barCategoryGap={chart.chart_type === 'histogram' ? 1 : '20%'}>
          {GRID}
          <XAxis dataKey="label" {...AXIS} label={xLabel} interval="preserveStartEnd" minTickGap={8} />
          <YAxis {...AXIS} tickFormatter={tick} label={yLabel} width={64} />
          <Tooltip {...TOOLTIP_STYLE} formatter={fmtValue} cursor={{ fill: '#1e293b' }} />
          <Bar dataKey="value" name={chart.y_label ?? undefined} fill={SERIES_COLORS[0]} radius={chart.chart_type === 'histogram' ? 0 : [4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      );
  }

  return (
    <div style={{ height }} className="w-full" data-testid={`chart-${chart.chart_type}`}>
      <ResponsiveContainer width="100%" height="100%">
        {body}
      </ResponsiveContainer>
    </div>
  );
}

/** Flatten chart points for CSV export / table view. */
export function chartRows(chart: ChartData): { headers: string[]; rows: Array<Array<string | number>> } {
  const { categorical, xy } = sanitizeChart(chart);
  const headers = [chart.x_label ?? 'x', chart.y_label ?? 'y'];
  if (chart.chart_type === 'scatter') {
    return { headers, rows: xy.map((p) => [p.x, p.y]) };
  }
  return { headers, rows: categorical.map((p) => [p.label, p.value]) };
}
