/**
 * Global Zustand store for the Sales Growth Analyzer dashboard.
 * Manages dataset lifecycle (via Web Worker), guided cascading filters,
 * cross-filter chips, per-row Item breakdowns, URL hash synchronization, and UI preferences.
 */
import { create } from 'zustand';
import {
  AllLevelsItemsResult,
  AnalysisQuery,
  AnalysisResult,
  DatasetMeta,
  DrillChip,
  GroupRow,
  InsightLevel,
  ItemTarget,
  Level,
  ProductScope,
  brandOptions,
  distributorOptions,
  itemOptions,
  subTypeOptions,
} from '../lib/aggregate';
import { SAMPLE_DATA_URL, TX_TYPES, TxType } from '../lib/config';
import { CheckboxFilterState, pruneCheckboxFilter } from '../lib/checkboxFilter';
import { DataErrorKind } from '../lib/columnar';
import { Metric } from '../lib/metrics';
import { ParseProgress } from '../lib/parse';
import {
  PeriodSelection,
  applyMonthFilterToPeriod,
  applyQuarterFilterToPeriod,
  buildPeriodSelection,
  defaultSelection,
  monthFilterState,
  prunePeriodSelection,
  quarterFilterState,
} from '../lib/periods';
import { workerClient } from '../workers/workerClient';
import {
  parseHashParams,
  validateHashAgainstMeta,
  serializeHashState,
  getHashSnapshot,
} from '../lib/hashState';

export type StatusFilter = 'all' | 'growing' | 'stable' | 'declining' | 'new' | 'lost';

export interface LoadErrorState {
  message: string;
  kind?: DataErrorKind;
  details?: string[];
}

/** Item breakdown state of one table row: loaded rows, or loading / error marker. */
export type ItemsEntry = GroupRow[] | 'loading' | 'error';

let lastSyncedHash: string | null = null;

function syncHashToUrl(st: DashboardState) {
  if (typeof window === 'undefined') return;
  const next = serializeHashState({
    metric: st.metric,
    line: st.lines[0] ?? st.line ?? null,
    lines: st.lines,
    period: st.period,
    mainTypes: st.mainTypes,
    subTypes: st.subTypes,
    distributors: st.distributors,
    excludedDistributors: st.excludedDistributors,
    territories: st.territories,
    txTypes: st.txTypes,
    brands: st.brands,
    items: st.items,
    drill: st.drill,
    driverLevel: st.driverLevel,
    showReturns: st.showReturns,
  });
  lastSyncedHash = next;
  if (window.location.hash !== next) {
    window.history.replaceState(null, '', next);
  }
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark';
  const hashTheme = parseHashParams(getHashSnapshot()).theme;
  if (hashTheme === 'light' || hashTheme === 'dark') {
    try {
      window.localStorage.setItem('sga-theme', hashTheme);
    } catch {
      // Ignore storage errors (e.g., private browsing)
    }
    return hashTheme;
  }
  const saved = window.localStorage.getItem('sga-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export interface DashboardState {
  // Data & Worker state
  meta: DatasetMeta | null;
  sourceName: string;
  loading: boolean;
  analyzing: boolean;
  progress: ParseProgress | null;
  error: LoadErrorState | null;
  result: AnalysisResult | null;
  /** Item breakdowns keyed by table row id (cleared whenever the analysis is refreshed). */
  itemsByRow: Record<string, ItemsEntry>;

  // Query state
  period: PeriodSelection;
  metric: Metric;
  line: string | null;
  lines: string[];
  txTypes: TxType[];
  mainTypes: string[];
  subTypes: string[];
  distributors: string[];
  excludedDistributors: string[];
  territories: string[];
  brands: string[];
  items: string[];
  drill: DrillChip[];

  // Chart & UI state
  chartLevel: Level;
  driverLevel: InsightLevel;
  showReturns: boolean;
  customerStatusFilter: StatusFilter;
  theme: 'light' | 'dark';

  // Actions
  loadSampleData: () => Promise<void>;
  refreshAnalysis: () => Promise<void>;
  fetchItems: (rowId: string, target: ItemTarget) => Promise<void>;
  fetchAllLevelsItems: (levels?: Level[]) => Promise<AllLevelsItemsResult | null>;
  setMetric: (metric: Metric) => void;
  setLine: (line: string | null) => void;
  setLines: (lines: string[]) => void;
  setPeriod: (patch: Partial<PeriodSelection>) => void;
  setQuarterFilter: (next: CheckboxFilterState) => void;
  setMonthFilter: (next: CheckboxFilterState) => void;
  setTxTypes: (txTypes: TxType[]) => void;
  setMainTypes: (mainTypes: string[]) => void;
  setSubTypes: (subTypes: string[]) => void;
  setDistributors: (distributors: string[]) => void;
  setDistributorFilter: (next: CheckboxFilterState) => void;
  setTerritories: (territories: string[]) => void;
  setBrands: (brands: string[]) => void;
  setItems: (items: string[]) => void;
  addDrillRow: (chips: DrillChip[]) => void;
  removeDrillChip: (index: number) => void;
  clearDrillChips: () => void;
  resetFilters: () => void;
  setChartLevel: (l: Level) => void;
  setDriverLevel: (l: InsightLevel) => void;
  setShowReturns: (show: boolean) => void;
  setCustomerStatusFilter: (s: StatusFilter) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  syncFromHash: (hashString?: string) => void;
}

const initialHash = parseHashParams(getHashSnapshot());

/** Incremented on every analysis refresh so stale Item responses are discarded. */
let analysisVersion = 0;
/** Incremented on every dataset load so stale load completions/errors are discarded. */
let loadVersion = 0;

function currentQuery(st: DashboardState): AnalysisQuery {
  return {
    period: st.period,
    txTypes: st.txTypes,
    line: st.lines[0] ?? st.line ?? null,
    lines: st.lines,
    brands: st.brands,
    items: st.items,
    mainTypes: st.mainTypes,
    subTypes: st.subTypes,
    distributors: st.distributors,
    excludeDistributors: st.excludedDistributors,
    territories: st.territories,
    drill: st.drill,
  };
}

/** Preserves exclude/include distributor intent across product scope changes (Line → Brand → Product → Distributor). */
function pruneDistributorSelection(
  st: DashboardState,
  scope: ProductScope,
): { distributors: string[]; excludedDistributors: string[] } {
  if (!st.meta) {
    return { distributors: st.distributors, excludedDistributors: st.excludedDistributors };
  }
  if (st.distributors.length === 0 && st.excludedDistributors.length === 0) {
    return { distributors: [], excludedDistributors: [] };
  }
  const cur: CheckboxFilterState =
    st.distributors.length > 0
      ? { mode: 'include', values: st.distributors }
      : { mode: 'exclude', values: st.excludedDistributors };
  const next = pruneCheckboxFilter(cur, distributorOptions(st.meta, scope));
  return next.mode === 'include'
    ? { distributors: next.values, excludedDistributors: [] }
    : { distributors: [], excludedDistributors: next.values };
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  meta: null,
  sourceName: '',
  loading: false,
  analyzing: false,
  progress: null,
  error: null,
  result: null,
  itemsByRow: {},

  period: { cyYear: 2026, pyYear: 2025, quarter: null, month: null, likeForLike: true },
  metric: initialHash.metric ?? 'value',
  line: initialHash.line ?? null,
  lines: initialHash.lines ?? (initialHash.line ? [initialHash.line] : []),
  txTypes: [...TX_TYPES],
  mainTypes: [],
  subTypes: [],
  distributors: [],
  excludedDistributors: [],
  territories: [],
  brands: [],
  items: [],
  drill: [],

  chartLevel: 'subtype',
  driverLevel: initialHash.driverLevel ?? 'subtype',
  showReturns: initialHash.showReturns ?? false,
  customerStatusFilter: 'all',
  theme: getInitialTheme(),

  loadSampleData: async () => {
    if (get().loading) return;
    const myLoad = ++loadVersion;
    set({ loading: true, error: null, progress: { phase: 'directory', ratio: 0.02, rows: 0 } });
    try {
      const { meta, sourceName } = await workerClient.loadUrl(SAMPLE_DATA_URL, (progress) => {
        if (myLoad !== loadVersion) return;
        set({ progress });
      });
      if (myLoad !== loadVersion) return;
      const defPeriod = defaultSelection(meta.availability);
      const currentHash = parseHashParams(getHashSnapshot());
      const v = validateHashAgainstMeta(currentHash, meta, defPeriod);
      set({
        meta,
        sourceName,
        metric: v.metric ?? get().metric,
        line: v.line,
        lines: v.lines,
        period: v.period,
        mainTypes: v.mainTypes,
        subTypes: v.subTypes,
        distributors: v.distributors,
        excludedDistributors: v.excludedDistributors,
        territories: v.territories,
        txTypes: v.txTypes,
        brands: v.brands,
        items: v.items,
        drill: v.drill,
        driverLevel: v.driverLevel ?? get().driverLevel,
        showReturns: v.showReturns ?? get().showReturns,
        loading: false,
        progress: null,
      });
      syncHashToUrl(get());
      await get().refreshAnalysis();
    } catch (e) {
      if (myLoad !== loadVersion) return;
      const err = e as { message?: string; kind?: DataErrorKind; details?: string[] };
      set({
        loading: false,
        progress: null,
        error: {
          message: err.message ?? 'Failed to load dataset.',
          kind: err.kind,
          details: err.details,
        },
      });
    }
  },

  refreshAnalysis: async () => {
    const st = get();
    if (!st.meta) return;
    const version = ++analysisVersion;
    set({ analyzing: true, itemsByRow: {} });
    try {
      const result = await workerClient.analyze(currentQuery(st));
      if (version !== analysisVersion) return;
      set({ result, analyzing: false, error: null, itemsByRow: {} });
    } catch (e) {
      if (version !== analysisVersion) return;
      if ((e as Error)?.name === 'AbortError') return;
      const err = e as { message?: string; kind?: DataErrorKind; details?: string[] };
      set({
        analyzing: false,
        error: { message: err.message ?? 'Aggregation error', kind: err.kind, details: err.details },
      });
    }
  },

  fetchItems: async (rowId, target) => {
    const st = get();
    if (!st.meta) return;
    const existing = st.itemsByRow[rowId];
    if (existing && existing !== 'error') return;
    const version = analysisVersion;
    set({ itemsByRow: { ...st.itemsByRow, [rowId]: 'loading' } });
    try {
      const rows = await workerClient.items(currentQuery(st), target);
      if (version !== analysisVersion) return;
      set({ itemsByRow: { ...get().itemsByRow, [rowId]: rows } });
    } catch {
      if (version !== analysisVersion) return;
      set({ itemsByRow: { ...get().itemsByRow, [rowId]: 'error' } });
    }
  },

  fetchAllLevelsItems: async (levels) => {
    const st = get();
    if (!st.meta) return null;
    const version = analysisVersion;
    const res = await workerClient.allLevelsItems(currentQuery(st), levels);
    if (version !== analysisVersion) return null;
    return res;
  },

  setMetric: (metric) => {
    set({ metric });
    syncHashToUrl(get());
  },

  setLine: (line) => {
    get().setLines(line ? [line] : []);
  },

  setLines: (lines) => {
    const st = get();
    const validBrands = st.meta ? new Set(brandOptions(st.meta, lines)) : null;
    const nextBrands = validBrands ? st.brands.filter((b) => validBrands.has(b)) : st.brands;
    const validItems = st.meta ? new Set(itemOptions(st.meta, lines, nextBrands)) : null;
    const nextItems = validItems ? st.items.filter((i) => validItems.has(i)) : st.items;
    set({
      lines,
      line: lines[0] ?? null,
      brands: nextBrands,
      items: nextItems,
      ...pruneDistributorSelection(st, { lines, brands: nextBrands, items: nextItems }),
    });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setPeriod: (patch) => {
    const st = get();
    let next: PeriodSelection = { ...st.period, ...patch };
    if (st.meta && (patch.cyYear !== undefined || patch.pyYear !== undefined)) {
      next = prunePeriodSelection(st.meta.availability, next);
    }
    set({ period: next });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setQuarterFilter: (next) => {
    const st = get();
    const updated = st.meta
      ? applyQuarterFilterToPeriod(st.meta.availability, st.period, next)
      : buildPeriodSelection(st.period, next, monthFilterState(st.period));
    set({ period: updated });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setMonthFilter: (next) => {
    const st = get();
    const updated = st.meta
      ? applyMonthFilterToPeriod(st.meta.availability, st.period, next)
      : buildPeriodSelection(st.period, quarterFilterState(st.period), next);
    set({ period: updated });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setTxTypes: (txTypes) => {
    set({ txTypes });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setMainTypes: (mainTypes) => {
    const st = get();
    const validSubTypes = st.meta
      ? new Set(subTypeOptions(st.meta, mainTypes))
      : null;
    const nextSubTypes = validSubTypes
      ? st.subTypes.filter((s) => validSubTypes.has(s))
      : st.subTypes;
    set({ mainTypes, subTypes: nextSubTypes });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setSubTypes: (subTypes) => {
    set({ subTypes });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setDistributors: (distributors) => {
    set({ distributors, excludedDistributors: [] });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setDistributorFilter: (next) => {
    set({
      distributors: next.mode === 'include' ? next.values : [],
      excludedDistributors: next.mode === 'exclude' ? next.values : [],
    });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setTerritories: (territories) => {
    set({ territories });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setBrands: (brands) => {
    const st = get();
    const validItems = st.meta ? new Set(itemOptions(st.meta, st.lines, brands)) : null;
    const nextItems = validItems ? st.items.filter((i) => validItems.has(i)) : st.items;
    set({
      brands,
      items: nextItems,
      ...pruneDistributorSelection(st, { lines: st.lines, brands, items: nextItems }),
    });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setItems: (items) => {
    const st = get();
    set({
      items,
      ...pruneDistributorSelection(st, { lines: st.lines, brands: st.brands, items }),
    });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  addDrillRow: (chips) => {
    const st = get();
    const nextDrill = [...st.drill];
    for (const chip of chips) {
      const idx = nextDrill.findIndex((c) => c.field === chip.field);
      if (idx >= 0) nextDrill[idx] = chip;
      else nextDrill.push(chip);
    }
    set({ drill: nextDrill });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  removeDrillChip: (index) => {
    const st = get();
    const nextDrill = st.drill.filter((_, i) => i !== index);
    set({ drill: nextDrill });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  clearDrillChips: () => {
    set({ drill: [] });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  resetFilters: () => {
    set({
      line: null,
      lines: [],
      txTypes: [...TX_TYPES],
      mainTypes: [],
      subTypes: [],
      distributors: [],
      excludedDistributors: [],
      territories: [],
      brands: [],
      items: [],
      drill: [],
    });
    syncHashToUrl(get());
    void get().refreshAnalysis();
  },

  setChartLevel: (chartLevel) => set({ chartLevel }),
  setDriverLevel: (driverLevel) => {
    set({ driverLevel });
    syncHashToUrl(get());
  },
  setShowReturns: (showReturns) => {
    set({ showReturns });
    syncHashToUrl(get());
  },
  setCustomerStatusFilter: (customerStatusFilter) => set({ customerStatusFilter }),

  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('sga-theme', theme);
      } catch {
        // Ignore storage errors
      }
    }
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  syncFromHash: (hashString?: string) => {
    const st = get();
    if (!st.meta) return;
    const hash = hashString ?? getHashSnapshot();
    if (lastSyncedHash !== null && hash === lastSyncedHash) return;
    const parsed = parseHashParams(hash);
    const v = validateHashAgainstMeta(parsed, st.meta, defaultSelection(st.meta.availability));
    lastSyncedHash = hash;
    set({
      metric: v.metric ?? 'value',
      line: v.line,
      lines: v.lines,
      period: v.period,
      mainTypes: v.mainTypes,
      subTypes: v.subTypes,
      distributors: v.distributors,
      excludedDistributors: v.excludedDistributors,
      territories: v.territories,
      txTypes: v.txTypes,
      brands: v.brands,
      items: v.items,
      drill: v.drill,
      driverLevel: v.driverLevel ?? 'subtype',
      showReturns: v.showReturns ?? false,
    });
    void get().refreshAnalysis();
  },
}));
