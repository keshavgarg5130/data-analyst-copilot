import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import type { AsyncState, DatasetSummary } from '../../api/types';
import { listAllDatasets } from '../../api/workspace';
import type { ChartSpec } from '../../api/workspaceTypes';
import { toErrorShape } from '../../utils/errors';
import { PINNED_CHARTS_KEY, SELECTION_KEY, readJson, removeKey, writeJson } from './storage';

export interface PinnedChart {
  id: string;
  datasetId: string;
  spec: ChartSpec;
  createdAt: string;
  /** Where the chart was pinned from; absent for pins made before this field existed. */
  source?: PinSource;
}

export type PinSource = 'suggestion' | 'builder' | 'copilot';

/** Must match the backend limit on session `dataset_ids` (schemas/session.py). */
export const MAX_SELECTED_DATASETS = 10;

interface Selection {
  selectedIds: string[];
  activeId: string | null;
}

export interface WorkspaceContextValue {
  datasets: AsyncState<DatasetSummary[]>;
  refreshDatasets: () => Promise<void>;
  datasetById: Map<string, DatasetSummary>;
  selectionNotice: string | null;
  dismissSelectionNotice: () => void;
  selectedIds: string[];
  activeId: string | null;
  selectedDatasets: DatasetSummary[];
  toggleDataset: (id: string) => void;
  selectDatasets: (ids: string[]) => void;
  registerUploaded: (uploaded: DatasetSummary[]) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setActive: (id: string) => void;
  pinnedCharts: PinnedChart[];
  pinChart: (datasetId: string, spec: ChartSpec, source?: PinSource) => void;
  unpinChart: (id: string) => void;
  resetWorkspace: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isPinnedList(value: unknown): value is PinnedChart[] {
  return (
    Array.isArray(value) &&
    value.every(
      (v) =>
        typeof v === 'object' &&
        v !== null &&
        typeof (v as PinnedChart).id === 'string' &&
        typeof (v as PinnedChart).datasetId === 'string' &&
        typeof (v as PinnedChart).spec === 'object' &&
        (v as PinnedChart).spec !== null &&
        typeof (v as PinnedChart).spec.x_column === 'string',
    )
  );
}

function isSelection(value: unknown): value is Selection {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Selection;
  return (
    Array.isArray(v.selectedIds) &&
    v.selectedIds.every((id) => typeof id === 'string') &&
    (v.activeId === null || typeof v.activeId === 'string')
  );
}

/** Keep selection valid: only existing datasets, active always one of the selected. */
export function normalizeSelection(selection: Selection, existing: Set<string> | null): Selection {
  const selectedIds = existing
    ? selection.selectedIds.filter((id) => existing.has(id))
    : selection.selectedIds;
  const activeId =
    selection.activeId && selectedIds.includes(selection.activeId)
      ? selection.activeId
      : (selectedIds[0] ?? null);
  return { selectedIds, activeId };
}

/**
 * Workspace state shared by every page: the dataset list, which datasets are selected for
 * analysis (and which one is active), and pinned charts. Selection and pins persist in the
 * browser; Copilot conversations persist server-side in analysis sessions.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [datasets, setDatasets] = useState<AsyncState<DatasetSummary[]>>({ status: 'loading' });
  const [selection, setSelectionState] = useState<Selection>(() =>
    readJson(SELECTION_KEY, isSelection, { selectedIds: [], activeId: null }),
  );
  // Mirror of `selection` so updates are computed outside React updaters (StrictMode
  // double-invokes updaters, which must stay side-effect free).
  const selectionRef = useRef<Selection>(selection);
  const setSelection = useCallback((next: Selection) => {
    selectionRef.current = next;
    setSelectionState(next);
    writeJson(SELECTION_KEY, next);
  }, []);
  const [pinnedCharts, setPinnedCharts] = useState<PinnedChart[]>(() =>
    readJson(PINNED_CHARTS_KEY, isPinnedList, []),
  );
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const refreshDatasets = useCallback(async () => {
    try {
      const items = await listAllDatasets();
      setDatasets({ status: 'success', data: items });
    } catch (err: unknown) {
      setDatasets({ status: 'error', error: toErrorShape(err, 'Could not load datasets.') });
    }
  }, []);

  useEffect(() => {
    void refreshDatasets();
  }, [refreshDatasets]);

  const existingIds = useMemo(
    () => (datasets.status === 'success' ? new Set(datasets.data.map((d) => d.id)) : null),
    [datasets],
  );

  // Known dataset IDs, updated synchronously by uploads so back-to-back selection changes
  // (several uploads finishing in one tick) never validate against a stale list.
  const knownIdsRef = useRef<Set<string> | null>(null);

  // Drop selections for datasets that no longer exist (e.g., deleted elsewhere).
  useEffect(() => {
    knownIdsRef.current = existingIds;
    if (!existingIds) return;
    const prev = selectionRef.current;
    const next = normalizeSelection(prev, existingIds);
    if (next.selectedIds.length !== prev.selectedIds.length || next.activeId !== prev.activeId) {
      setSelection(next);
    }
  }, [existingIds, setSelection]);

  const applySelection = useCallback(
    (updater: (prev: Selection) => Selection) => {
      let next = normalizeSelection(updater(selectionRef.current), knownIdsRef.current);
      if (next.selectedIds.length > MAX_SELECTED_DATASETS) {
        next = normalizeSelection(
          { ...next, selectedIds: next.selectedIds.slice(0, MAX_SELECTED_DATASETS) },
          null,
        );
        setSelectionNotice(
          `Up to ${MAX_SELECTED_DATASETS} datasets can be selected for analysis; only the first ${MAX_SELECTED_DATASETS} were selected.`,
        );
      }
      setSelection(next);
    },
    [setSelection],
  );

  const toggleDataset = useCallback(
    (id: string) =>
      applySelection((prev) => ({
        ...prev,
        selectedIds: prev.selectedIds.includes(id)
          ? prev.selectedIds.filter((s) => s !== id)
          : [...prev.selectedIds, id],
      })),
    [applySelection],
  );

  const selectDatasets = useCallback(
    (ids: string[]) =>
      applySelection((prev) => ({
        ...prev,
        selectedIds: [...prev.selectedIds, ...ids.filter((id) => !prev.selectedIds.includes(id))],
      })),
    [applySelection],
  );

  const registerUploaded = useCallback(
    (uploaded: DatasetSummary[]) => {
      if (uploaded.length === 0) return;
      const ids = uploaded.map((d) => d.id);
      if (knownIdsRef.current) knownIdsRef.current = new Set([...knownIdsRef.current, ...ids]);
      setDatasets((prev) =>
        prev.status === 'success'
          ? { status: 'success', data: [...uploaded, ...prev.data.filter((d) => !ids.includes(d.id))] }
          : prev,
      );
      applySelection((prev) => ({
        ...prev,
        selectedIds: [...prev.selectedIds, ...ids.filter((id) => !prev.selectedIds.includes(id))],
      }));
    },
    [applySelection],
  );

  const selectAll = useCallback(() => {
    if (datasets.status !== 'success') return;
    applySelection((prev) => ({ ...prev, selectedIds: datasets.data.map((d) => d.id) }));
  }, [applySelection, datasets]);

  const clearSelection = useCallback(
    () => applySelection(() => ({ selectedIds: [], activeId: null })),
    [applySelection],
  );

  const setActive = useCallback(
    (id: string) =>
      applySelection((prev) => ({
        selectedIds: prev.selectedIds.includes(id) ? prev.selectedIds : [...prev.selectedIds, id],
        activeId: id,
      })),
    [applySelection],
  );

  const pinChart = useCallback((datasetId: string, spec: ChartSpec, source?: PinSource) => {
    setPinnedCharts((prev) => {
      const pin: PinnedChart = { id: newId(), datasetId, spec, createdAt: new Date().toISOString() };
      if (source) pin.source = source;
      const next = [pin, ...prev];
      writeJson(PINNED_CHARTS_KEY, next);
      return next;
    });
  }, []);

  const unpinChart = useCallback((id: string) => {
    setPinnedCharts((prev) => {
      const next = prev.filter((c) => c.id !== id);
      writeJson(PINNED_CHARTS_KEY, next);
      return next;
    });
  }, []);

  const resetWorkspace = useCallback(() => {
    removeKey(PINNED_CHARTS_KEY);
    setPinnedCharts([]);
    setSelection({ selectedIds: [], activeId: null });
  }, [setSelection]);

  const datasetById = useMemo(
    () =>
      new Map(datasets.status === 'success' ? datasets.data.map((d) => [d.id, d] as const) : []),
    [datasets],
  );

  const selectedDatasets = useMemo(
    () =>
      selection.selectedIds
        .map((id) => datasetById.get(id))
        .filter((d): d is DatasetSummary => d !== undefined),
    [selection.selectedIds, datasetById],
  );

  const value: WorkspaceContextValue = {
    datasets,
    refreshDatasets,
    datasetById,
    selectionNotice,
    dismissSelectionNotice: () => setSelectionNotice(null),
    selectedIds: selection.selectedIds,
    activeId: selection.activeId,
    selectedDatasets,
    toggleDataset,
    selectDatasets,
    registerUploaded,
    selectAll,
    clearSelection,
    setActive,
    pinnedCharts,
    pinChart,
    unpinChart,
    resetWorkspace,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside <WorkspaceProvider>.');
  }
  return ctx;
}
