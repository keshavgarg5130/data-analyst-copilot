/**
 * Data quality report built only from measured backend results: the stored dataset profile
 * (missing values, duplicates, uniqueness) and IQR outlier detection. Nothing is estimated.
 */
import type { DatasetDetail } from '../../api/types';
import type { AnomalyReport } from '../../api/workspaceTypes';

export type Severity = 'critical' | 'warning' | 'info';

export interface QualityFinding {
  kind: 'duplicate_rows' | 'empty_column' | 'high_missing' | 'constant_column' | 'iqr_outliers';
  severity: Severity;
  column: string | null;
  message: string;
}

export interface ColumnQuality {
  name: string;
  dtype: string;
  semanticType: string;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  outlierCount: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

export interface QualityReport {
  rowCount: number;
  columnCount: number;
  missingCellCount: number;
  missingCellPct: number;
  duplicateRowCount: number;
  columns: ColumnQuality[];
  findings: QualityFinding[];
}

export const HIGH_MISSING_PCT = 20;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : 0);

export function buildQualityReport(dataset: DatasetDetail, outliers: AnomalyReport | null): QualityReport {
  const { profile } = dataset;
  const rows = profile.row_count;
  const iqr = new Map(
    (outliers?.findings ?? []).filter((f) => f.method === 'iqr').map((f) => [f.column, f.details] as const),
  );
  const numericNames = new Set(profile.columns.filter((c) => c.semantic_type === 'numeric').map((c) => c.name));

  const columns: ColumnQuality[] = profile.columns.map((c) => {
    const d = iqr.get(c.name);
    const isNumeric = numericNames.has(c.name) && outliers !== null;
    return {
      name: c.name,
      dtype: c.dtype,
      semanticType: c.semantic_type,
      missingCount: c.missing_count,
      missingPct: c.missing_percentage,
      uniqueCount: c.unique_count,
      // Numeric columns without an IQR finding were checked and had no outliers.
      outlierCount: d ? (num(d.outlier_count) ?? 0) : isNumeric ? 0 : null,
      lowerBound: d ? num(d.lower_bound) : null,
      upperBound: d ? num(d.upper_bound) : null,
    };
  });

  const findings: QualityFinding[] = [];
  if (profile.duplicate_row_count > 0) {
    findings.push({
      kind: 'duplicate_rows',
      severity: 'warning',
      column: null,
      message: `${profile.duplicate_row_count.toLocaleString()} duplicate row(s) (${pct(profile.duplicate_row_count, rows)}% of rows).`,
    });
  }
  for (const c of columns) {
    if (rows > 0 && c.missingCount === rows) {
      findings.push({ kind: 'empty_column', severity: 'critical', column: c.name, message: `Column '${c.name}' is completely empty.` });
    } else if (c.missingPct >= HIGH_MISSING_PCT) {
      findings.push({ kind: 'high_missing', severity: 'warning', column: c.name, message: `Column '${c.name}' is missing ${c.missingPct}% of values.` });
    } else if (rows > 1 && c.uniqueCount === 1) {
      findings.push({ kind: 'constant_column', severity: 'info', column: c.name, message: `Column '${c.name}' has a single constant value.` });
    }
    if (c.outlierCount) {
      const range = c.lowerBound !== null && c.upperBound !== null ? ` outside ${c.lowerBound} – ${c.upperBound}` : '';
      findings.push({ kind: 'iqr_outliers', severity: 'info', column: c.name, message: `Column '${c.name}' has ${c.outlierCount.toLocaleString()} outlier(s)${range} (1.5×IQR).` });
    }
  }

  const missingCellCount = columns.reduce((s, c) => s + c.missingCount, 0);
  return {
    rowCount: rows,
    columnCount: profile.column_count,
    missingCellCount,
    missingCellPct: pct(missingCellCount, rows * profile.column_count),
    duplicateRowCount: profile.duplicate_row_count,
    columns,
    findings,
  };
}
