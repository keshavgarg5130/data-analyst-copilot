import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

import type { ChartData, JsonValue } from '../../api/types';
import { EmptyState } from '../ui/EmptyState';
import { Panel } from '../ui/Panel';

export interface ChartDatum {
  label: string;
  value: number;
}

interface ChartCardProps {
  title: string;
  subtitle?: string;
  data?: ChartDatum[];
  chartData?: ChartData | null;
}

const CHART_COLORS = ['#6366f1', '#22d3ee', '#34d399', '#f59e0b', '#fb7185', '#a78bfa'];

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  borderColor: '#334155',
  borderRadius: '0.5rem',
  color: '#f1f5f9',
};

interface NormalizedPoint {
  label: string;
  value: number;
  xValue?: number;
  yValue?: number;
}

function scalarToLabel(value: JsonValue): string {
  if (value === null) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function scalarToNumber(value: JsonValue): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeChartData(chartData: ChartData): NormalizedPoint[] {
  const rawPoints = chartData.data.length > 0 ? chartData.data : (chartData.series[0]?.data ?? []);
  const points: NormalizedPoint[] = [];
  for (const point of rawPoints) {
    const numericY = scalarToNumber(point.y);
    if (numericY === null) {
      continue;
    }
    const numericX = scalarToNumber(point.x);
    points.push({
      label: scalarToLabel(point.x),
      value: numericY,
      xValue: numericX ?? undefined,
      yValue: numericY,
    });
  }
  return points;
}

export function ChartCard({ title, subtitle, data, chartData }: ChartCardProps) {
  const chartType = (chartData?.chart_type ?? 'bar').toLowerCase();
  const points: NormalizedPoint[] = chartData
    ? normalizeChartData(chartData)
    : (data ?? []).map((datum) => ({ label: datum.label, value: datum.value }));
  const scatterPoints = points.filter(
    (point) => point.xValue !== undefined && point.yValue !== undefined,
  );
  const hasData = chartType === 'scatter' ? scatterPoints.length > 0 : points.length > 0;
  const resolvedSubtitle =
    subtitle ??
    (chartData
      ? [chartData.x_label, chartData.y_label].filter((value) => Boolean(value)).join(' · ') ||
        undefined
      : undefined);

  return (
    <Panel title={title} subtitle={resolvedSubtitle}>
      {!hasData ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No chart data"
          description="No plottable points were returned for this visualization. Try a different grouping, metric, or filter."
        />
      ) : (
        <div className="h-64 w-full" role="img" aria-label={`${title} chart`}>
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'line' ? (
              <LineChart data={points} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            ) : chartType === 'pie' ? (
              <PieChart>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Pie data={points} dataKey="value" nameKey="label" outerRadius={90}>
                  {points.map((point, index) => (
                    <Cell
                      key={`${point.label}-${index}`}
                      fill={CHART_COLORS[index % CHART_COLORS.length] ?? '#6366f1'}
                    />
                  ))}
                </Pie>
              </PieChart>
            ) : chartType === 'scatter' ? (
              <ScatterChart margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  type="number"
                  dataKey="xValue"
                  name={chartData?.x_label ?? 'x'}
                  stroke="#94a3b8"
                  fontSize={12}
                />
                <YAxis
                  type="number"
                  dataKey="yValue"
                  name={chartData?.y_label ?? 'y'}
                  stroke="#94a3b8"
                  fontSize={12}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Scatter data={scatterPoints} fill="#6366f1" />
              </ScatterChart>
            ) : (
              <BarChart data={points} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}
