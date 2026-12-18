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

import { toErrorShape } from '../../api/client';
import { listAllDatasets } from '../../api/datasets';
import {
  clearMessages,
  createSession,
  getSession,
  listMessages,
  updateSessionDatasets,
} from '../../api/sessions';
import type {
  ApiClientErrorShape,
  AsyncState,
  CellValue,
  ChartRequest,
  ChartResponse,
  DatasetSummary,
  ResultColumn,
  SessionMessage,
} from '../../api/types';
import {
  SESSION_KEY,
  pinnedChartsKey,
  readJson,
  removeKey,
  writeJson,
} from './storage';

export interface PinnedChart {
  id: string;
  datasetId: string;
  spec: ChartRequest;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  datasetIds: string[];
  createdAt: string;
  errorCode?: string;
  sql?: string | null;
  columns?: ResultColumn[] | null;
  rows?: CellValue[][] | null;
  truncated?: boolean;
  chart?: ChartResponse | null;
  chartSpec?: Record<string, unknown> | null;
}

export function fromSessionMessage(m: SessionMessage): ChatMessage {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    datasetIds: m.dataset_ids,
    createdAt: m.created_at,
    sql: m.sql,
    columns: m.columns,
    rows: m.rows,
    truncated: m.truncated,
    chart: m.chart,
    chartSpec: m.chart_spec,
  };
}

/** Must match the backend limit on `dataset_ids` (schemas/session.py). */
export const MAX_SELECTED_DATASETS = 50;

interface Selection {
  selectedIds: string[];
  activeId: string | null;
}

export interface WorkspaceContextValue {
  datasets: AsyncState<DatasetSummary[]>;
  refreshDatasets: () => Promise<void>;
  datasetById: Map<string, DatasetSummary>;
  sessionId: string | null;
  sessionError: ApiClientErrorShape | null;
  syncError: ApiClientErrorShape | null;
  selectionNotice: string | null;
  dismissSelectionNotice: () => void;
  /** Resolves true once the server holds the current selection (retries a failed save). */
  whenSelectionSynced: () => Promise<boolean>;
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
  pinChart: (datasetId: string, spec: ChartRequest) => void;
  unpinChart: (id: string) => void;
  messages: ChatMessage[];
  appendMessage: (message: Omit<ChatMessage, 'id' | 'createdAt'>) => void;
  clearConversation: () => Promise<void>;
  resetWorkspace: () => Promise<void>;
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
        typeof (v as PinnedChart).spec === 'object',
    )
  );
}

function selectionKey(selection: Selection): string {
  return `${selection.activeId ?? ''}|${selection.selectedIds.join(',')}`;
}

/** Keep selection valid: only existing datasets, active always one of the selected. */
export function normalizeSelection(
  selection: Selection,
  existing: Set<string> | null,
): Selection {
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
 * Workspace state shared by every page: dataset list, the analysis session (persisted
 * server-side with its selected/active datasets), pinned charts and the chat transcript.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [datasets, setDatasets] = useState<AsyncState<DatasetSummary[]>>({ status: 'loading' });
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<ApiClientErrorShape | null>(null);
  const [syncError, setSyncError] = useState<ApiClientErrorShape | null>(null);
  const [selection, setSelectionState] = useState<Selection>({ selectedIds: [], activeId: null });
  // Mirror of `selection` so updates can be computed and synced outside React updaters
  // (StrictMode double-invokes updaters, which must stay side-effect free).
  const selectionRef = useRef<Selection>(selection);
  const setSelection = useCallback((next: Selection) => {
    selectionRef.current = next;
    setSelectionState(next);
  }, []);
  const [pinnedCharts, setPinnedCharts] = useState<PinnedChart[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  // Selection saves are serialized: at most one PUT in flight, always sending the latest
  // selection, so the server can never apply an older selection after a newer one.
  const syncedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const initStartedRef = useRef(false);

  const refreshDatasets = useCallback(async () => {
    try {
      const items = await listAllDatasets();
      setDatasets({ status: 'success', data: items });
    } catch (err: unknown) {
      setDatasets({ status: 'error', error: toErrorShape(err) });
    }
  }, []);

  const loadSessionState = useCallback((id: string, ids: string[], active: string | null) => {
    setSessionId(id);
    sessionIdRef.current = id;
    syncedKeyRef.current = selectionKey({ selectedIds: ids, activeId: active });
    setSelection({ selectedIds: ids, activeId: active });
    setPinnedCharts(readJson(pinnedChartsKey(id), isPinnedList, []));
    setMessages([]);
    listMessages(id)
      .then((items) => {
        if (sessionIdRef.current === id) setMessages(items.map(fromSessionMessage));
      })
      .catch((err: unknown) => {
        if (sessionIdRef.current !== id) return;
        const e = toErrorShape(err);
        setMessages([
          {
            id: newId(),
            role: 'error',
            content: `Conversation history could not be loaded: ${e.message}`,
            datasetIds: [],
            createdAt: new Date().toISOString(),
            errorCode: e.code,
          },
        ]);
      });
  }, [setSelection]);

  const startSession = useCallback(async () => {
    const created = await createSession({ dataset_ids: [], active_dataset_id: null });
    writeJson(SESSION_KEY, created.id);
    loadSessionState(created.id, created.dataset_ids, created.active_dataset_id);
  }, [loadSessionState]);

  // Initial load: datasets + restore (or create) the persisted analysis session.
  // Guarded so StrictMode's double effect run cannot create two sessions.
  useEffect(() => {
    if (initStartedRef.current) return;
    initStartedRef.current = true;
    void refreshDatasets();
    const storedId = readJson<string | null>(
      SESSION_KEY,
      (v): v is string => typeof v === 'string',
      null,
    );
    const restore = async () => {
      try {
        if (typeof storedId === 'string') {
          try {
            const session = await getSession(storedId);
            loadSessionState(session.id, session.dataset_ids, session.active_dataset_id);
            return;
          } catch (err: unknown) {
            if (toErrorShape(err).statusCode !== 404) throw err;
          }
        }
        await startSession();
      } catch (err: unknown) {
        setSessionError(toErrorShape(err));
      }
    };
    void restore();
  }, [refreshDatasets, loadSessionState, startSession]);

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

  const syncSelection = useCallback((): Promise<boolean> => {
    if (inFlightRef.current) return inFlightRef.current;
    const run = async (): Promise<boolean> => {
      for (;;) {
        const id = sessionIdRef.current;
        if (!id) return false;
        const target = selectionRef.current;
        const key = selectionKey(target);
        if (key === syncedKeyRef.current) return true;
        try {
          await updateSessionDatasets(id, {
            dataset_ids: target.selectedIds,
            active_dataset_id: target.activeId,
          });
          syncedKeyRef.current = key;
          setSyncError(null);
        } catch (err: unknown) {
          setSyncError(toErrorShape(err));
          return false;
        }
      }
    };
    const promise = run().finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = promise;
    return promise;
  }, []);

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
      void syncSelection();
    },
    [setSelection, syncSelection],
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

  const pinChart = useCallback(
    (datasetId: string, spec: ChartRequest) => {
      setPinnedCharts((prev) => {
        const next = [
          { id: newId(), datasetId, spec, createdAt: new Date().toISOString() },
          ...prev,
        ];
        if (sessionId) writeJson(pinnedChartsKey(sessionId), next);
        return next;
      });
    },
    [sessionId],
  );

  const unpinChart = useCallback(
    (id: string) => {
      setPinnedCharts((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (sessionId) writeJson(pinnedChartsKey(sessionId), next);
        return next;
      });
    },
    [sessionId],
  );

  // Messages are persisted by the backend on successful answers; local appends cover the
  // optimistic question and error turns, which are intentionally not stored server-side.
  const appendMessage = useCallback((message: Omit<ChatMessage, 'id' | 'createdAt'>) => {
    setMessages((prev) => [...prev, { ...message, id: newId(), createdAt: new Date().toISOString() }]);
  }, []);

  const clearConversation = useCallback(async () => {
    if (!sessionId) return;
    try {
      await clearMessages(sessionId);
      setMessages([]);
    } catch (err: unknown) {
      const e = toErrorShape(err);
      appendMessage({ role: 'error', content: `Could not clear the conversation: ${e.message}`, datasetIds: [], errorCode: e.code });
    }
  }, [sessionId, appendMessage]);

  const resetWorkspace = useCallback(async () => {
    if (sessionId) removeKey(pinnedChartsKey(sessionId));
    try {
      setSessionError(null);
      await startSession();
    } catch (err: unknown) {
      setSessionError(toErrorShape(err));
    }
  }, [sessionId, startSession]);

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
    sessionId,
    sessionError,
    syncError,
    selectionNotice,
    dismissSelectionNotice: () => setSelectionNotice(null),
    whenSelectionSynced: syncSelection,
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
    messages,
    appendMessage,
    clearConversation,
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
