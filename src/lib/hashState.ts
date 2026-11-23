import { DatasetMeta, DrillChip, InsightLevel, brandOptions, distributorOptions, itemOptions, subTypeOptions } from './aggregate';
import {
  ALL_CHECKED,
  CheckboxFilterState,
  pruneCheckboxFilter,
  resolveCheckboxFilter,
} from './checkboxFilter';
import { METRICS, Metric } from './metrics';
import {
  PeriodSelection,
  availableMonthsForQuarters,
  availableQuartersForYears,
  buildPeriodSelection,
  monthFilterState,
  monthLabel,
  parseQuarterLabel,
  quarterFilterState,
  quarterLabel,
} from './periods';

export type HeatmapMode = 'yoy' | 'pp';
const VALID_DRIVER_LEVELS: readonly InsightLevel[] = ['subtype', 'chain', 'territory', 'item'];

export interface ParsedHashState {
  metric?: Metric;
  line?: string | null;
  lines?: string[];
  cyYear?: number;
  quarter?: number | null;
  quarters?: number[];
  excludedQuarters?: number[];
  month?: number | null;
  months?: number[];
  excludedMonths?: number[];
  likeForLike?: boolean;
  brands?: string[];
  items?: string[];
  mainTypes?: string[];
  subTypes?: string[];
  distributors?: string[];
  excludedDistributors?: string[];
  territories?: string[];
  txTypes?: ('Sales' | 'Return Sales')[];
  drill?: DrillChip[];
  driverLevel?: InsightLevel;
  showReturns?: boolean;
  heatmapMode?: HeatmapMode;
}

export function parseHashParams(hashString: string): ParsedHashState {
  if (!hashString) return {};
  const raw = hashString.replace(/^#/, '');
  if (!raw) return {};

  const params = new URLSearchParams(raw);
  const out: ParsedHashState = {};

  if (params.has('metric')) {
    const m = params.get('metric') as Metric;
    if (METRICS.includes(m)) out.metric = m;
  }

  if (params.has('line')) {
    const l = params.get('line')!;
    if (l === 'all' || l === '') {
      out.line = null;
      out.lines = [];
    } else {
      const parts = l.split(',').filter(Boolean);
      out.lines = parts;
      out.line = parts[0] ?? null;
    }
  }

  if (params.has('lines')) {
    const ls = params.get('lines')!;
    if (ls === 'all' || ls === '') {
      out.line = null;
      out.lines = [];
    } else {
      const parts = ls.split(',').filter(Boolean);
      out.lines = parts;
      out.line = parts[0] ?? null;
    }
  }

  if (params.has('year')) {
    const y = parseInt(params.get('year')!, 10);
    if (!Number.isNaN(y)) out.cyYear = y;
  }

  if (params.has('q')) {
    const qRaw = params.get('q')!;
    if (qRaw === 'all' || qRaw === '') {
      out.quarter = null;
      out.quarters = [];
    } else {
      const parsedQs = [
        ...new Set(
          qRaw
            .split(',')
            .map((s) => parseInt(s, 10))
            .filter((q) => Number.isInteger(q) && q >= 1 && q <= 4),
        ),
      ].sort((a, b) => a - b);
      if (parsedQs.length > 0) {
        out.quarters = parsedQs;
        out.quarter = parsedQs.length === 1 ? parsedQs[0] : null;
      }
    }
  }

  if (params.has('excludeQ')) {
    const eqRaw = params.get('excludeQ')!;
    if (eqRaw) {
      const parsedExclQ = [
        ...new Set(
          eqRaw
            .split(',')
            .map((s) => parseInt(s, 10))
            .filter((q) => Number.isInteger(q) && q >= 1 && q <= 4),
        ),
      ].sort((a, b) => a - b);
      if (parsedExclQ.length > 0) out.excludedQuarters = parsedExclQ;
    }
  }

  if (params.has('m')) {
    const mRaw = params.get('m')!;
    if (mRaw === 'all' || mRaw === '') {
      out.month = null;
      out.months = [];
    } else {
      const parsedMs = [
        ...new Set(
          mRaw
            .split(',')
            .map((s) => parseInt(s, 10))
            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12),
        ),
      ].sort((a, b) => a - b);
      if (parsedMs.length > 0) {
        out.months = parsedMs;
        out.month = parsedMs.length === 1 ? parsedMs[0] : null;
      }
    }
  }

  if (params.has('excludeM')) {
    const emRaw = params.get('excludeM')!;
    if (emRaw) {
      const parsedExclM = [
        ...new Set(
          emRaw
            .split(',')
            .map((s) => parseInt(s, 10))
            .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12),
        ),
      ].sort((a, b) => a - b);
      if (parsedExclM.length > 0) out.excludedMonths = parsedExclM;
    }
  }

  if (params.has('lfl')) {
    out.likeForLike = params.get('lfl') !== '0' && params.get('lfl') !== 'false';
  }

  if (params.has('mainTypes')) {
    const mt = params.get('mainTypes')!;
    if (mt) out.mainTypes = mt.split(',').filter(Boolean);
  }

  if (params.has('subTypes')) {
    const st = params.get('subTypes')!;
    if (st) out.subTypes = st.split(',').filter(Boolean);
  }

  if (params.has('distributors')) {
    const d = params.get('distributors')!;
    if (d) out.distributors = d.split(',').filter(Boolean);
  }

  if (params.has('excludeDistributors')) {
    const d = params.get('excludeDistributors')!;
    if (d) out.excludedDistributors = d.split(',').filter(Boolean);
  }

  if (params.has('territories')) {
    const tr = params.get('territories')!;
    if (tr) out.territories = tr.split(',').filter(Boolean);
  }

  if (params.has('txTypes')) {
    const tt = params.get('txTypes')!;
    if (tt) {
      const parsed = tt.split(',').filter((t): t is 'Sales' | 'Return Sales' => t === 'Sales' || t === 'Return Sales');
      if (parsed.length > 0) out.txTypes = parsed;
    }
  }

  if (params.has('brands')) {
    const b = params.get('brands')!;
    if (b) out.brands = b.split(',').filter(Boolean);
  }

  if (params.has('items')) {
    const it = params.get('items')!;
    if (it) out.items = it.split(',').filter(Boolean);
  }

  if (params.has('drill')) {
    try {
      const parsed = JSON.parse(params.get('drill')!);
      if (Array.isArray(parsed)) {
        out.drill = parsed.filter(
          (c) => c && typeof c.field === 'string' && typeof c.value === 'string' && typeof c.label === 'string',
        );
      }
    } catch {
      // ignore invalid json in drill
    }
  }

  if (params.has('dlv')) {
    const dlv = params.get('dlv') as InsightLevel;
    if (VALID_DRIVER_LEVELS.includes(dlv)) out.driverLevel = dlv;
  }

  if (params.has('ret')) {
    const ret = params.get('ret');
    out.showReturns = ret === '1' || ret === 'true';
  }

  if (params.has('hmm')) {
    const hmm = params.get('hmm');
    if (hmm === 'yoy' || hmm === 'pp') out.heatmapMode = hmm;
  }

  return out;
}

export function validateHashAgainstMeta(
  parsed: ParsedHashState,
  meta: DatasetMeta,
  currentPeriod: PeriodSelection,
): {
  metric?: Metric;
  line: string | null;
  lines: string[];
  period: PeriodSelection;
  mainTypes: string[];
  subTypes: string[];
  distributors: string[];
  excludedDistributors: string[];
  territories: string[];
  txTypes: ('Sales' | 'Return Sales')[];
  brands: string[];
  items: string[];
  drill: DrillChip[];
  driverLevel?: InsightLevel;
  showReturns?: boolean;
  heatmapMode?: HeatmapMode;
} {
  const rawLines = parsed.lines ?? (parsed.line ? [parsed.line] : []);
  const lines = rawLines.filter((l) => meta.lines.includes(l));
  const line = lines[0] ?? null;

  const cyYear =
    parsed.cyYear && meta.availability.years.includes(parsed.cyYear)
      ? parsed.cyYear
      : currentPeriod.cyYear;
  const pyYear = cyYear - 1;

  const availQLabels = availableQuartersForYears(meta.availability, cyYear, pyYear).map(quarterLabel);
  const rawQState: CheckboxFilterState =
    parsed.quarters && parsed.quarters.length > 0
      ? { mode: 'include', values: parsed.quarters.map(quarterLabel) }
      : parsed.excludedQuarters && parsed.excludedQuarters.length > 0
        ? { mode: 'exclude', values: parsed.excludedQuarters.map(quarterLabel) }
        : parsed.quarters !== undefined || parsed.quarter === null
          ? ALL_CHECKED
          : parsed.quarter !== undefined
            ? { mode: 'include', values: [quarterLabel(parsed.quarter)] }
            : quarterFilterState(currentPeriod);
  const prunedQ = pruneCheckboxFilter(rawQState, availQLabels);
  const checkedQs = resolveCheckboxFilter(prunedQ, availQLabels)
    .checked.map(parseQuarterLabel)
    .filter((q): q is number => q !== null);

  const availMLabels = availableMonthsForQuarters(
    meta.availability,
    cyYear,
    pyYear,
    checkedQs,
  ).map(monthLabel);
  const rawMState: CheckboxFilterState =
    parsed.months && parsed.months.length > 0
      ? { mode: 'include', values: parsed.months.map(monthLabel) }
      : parsed.excludedMonths && parsed.excludedMonths.length > 0
        ? { mode: 'exclude', values: parsed.excludedMonths.map(monthLabel) }
        : parsed.months !== undefined || parsed.month === null
          ? ALL_CHECKED
          : parsed.month !== undefined
            ? { mode: 'include', values: [monthLabel(parsed.month)] }
            : monthFilterState(currentPeriod);
  const prunedM = pruneCheckboxFilter(rawMState, availMLabels);

  const likeForLike = parsed.likeForLike ?? currentPeriod.likeForLike ?? true;
  const period = buildPeriodSelection({ cyYear, pyYear, likeForLike }, prunedQ, prunedM);

  const mainTypes = parsed.mainTypes
    ? parsed.mainTypes.filter((m) => meta.mainTypes.includes(m))
    : [];

  const availableSubTypes = subTypeOptions(meta, mainTypes);
  const subTypes = parsed.subTypes
    ? parsed.subTypes.filter((s) => availableSubTypes.includes(s))
    : [];

  const territories = parsed.territories
    ? parsed.territories.filter((t) => meta.territories.includes(t))
    : [];

  const txTypes = parsed.txTypes && parsed.txTypes.length > 0
    ? parsed.txTypes
    : (['Sales', 'Return Sales'] as ('Sales' | 'Return Sales')[]);

  const availableBrands = brandOptions(meta, lines);
  const brands = parsed.brands
    ? parsed.brands.filter((b) => availableBrands.includes(b))
    : [];

  const availableItems = itemOptions(meta, lines, brands);
  const items = parsed.items
    ? parsed.items.filter((it) => availableItems.includes(it))
    : [];

  const availableDistributors = distributorOptions(meta, { lines, brands, items });
  const distributorsPruned = parsed.distributors?.length
    ? pruneCheckboxFilter({ mode: 'include', values: parsed.distributors }, availableDistributors)
    : null;
  const distributors =
    distributorsPruned?.mode === 'include' ? distributorsPruned.values : [];
  const excludedDistributors =
    parsed.distributors?.length || !parsed.excludedDistributors?.length
      ? []
      : pruneCheckboxFilter(
          { mode: 'exclude', values: parsed.excludedDistributors },
          availableDistributors,
        ).values;

  const validDrillFields = new Set(['SubType', 'Chain', 'Distributor', 'Territory', 'Brick', 'Customer', 'CustomerID', 'Item']);
  const drill = (parsed.drill ?? []).filter((c) => validDrillFields.has(c.field));

  return {
    metric: parsed.metric,
    line,
    lines,
    period,
    mainTypes,
    subTypes,
    distributors,
    excludedDistributors,
    territories,
    txTypes,
    brands,
    items,
    drill,
    driverLevel: parsed.driverLevel,
    showReturns: parsed.showReturns,
    heatmapMode: parsed.heatmapMode,
  };
}

export function serializeHashState(state: {
  metric: Metric;
  line?: string | null;
  lines?: string[];
  period: PeriodSelection;
  mainTypes: string[];
  subTypes?: string[];
  distributors?: string[];
  excludedDistributors?: string[];
  territories?: string[];
  txTypes: ('Sales' | 'Return Sales')[];
  brands?: string[];
  items?: string[];
  drill: DrillChip[];
  driverLevel?: InsightLevel;
  showReturns?: boolean;
  heatmapMode?: HeatmapMode;
}): string {
  const params = new URLSearchParams();
  if (state.metric) params.set('metric', state.metric);
  const effLines =
    state.lines && state.lines.length > 0
      ? state.lines
      : state.line
        ? [state.line]
        : [];
  if (effLines.length > 0) params.set('line', effLines.join(','));
  params.set('year', String(state.period.cyYear));
  if (state.period.quarters && state.period.quarters.length > 0) {
    params.set('q', state.period.quarters.join(','));
  } else if (state.period.excludedQuarters && state.period.excludedQuarters.length > 0) {
    params.set('excludeQ', state.period.excludedQuarters.join(','));
  } else if (state.period.quarter !== null) {
    params.set('q', String(state.period.quarter));
  } else {
    params.set('q', 'all');
  }

  if (state.period.months && state.period.months.length > 0) {
    params.set('m', state.period.months.join(','));
  } else if (state.period.excludedMonths && state.period.excludedMonths.length > 0) {
    params.set('excludeM', state.period.excludedMonths.join(','));
  } else if (state.period.month !== null) {
    params.set('m', String(state.period.month));
  }
  if (!state.period.likeForLike) {
    params.set('lfl', '0');
  }
  if (state.mainTypes && state.mainTypes.length > 0) {
    params.set('mainTypes', state.mainTypes.join(','));
  }
  if (state.subTypes && state.subTypes.length > 0) {
    params.set('subTypes', state.subTypes.join(','));
  }
  if (state.distributors && state.distributors.length > 0) {
    params.set('distributors', state.distributors.join(','));
  } else if (state.excludedDistributors && state.excludedDistributors.length > 0) {
    params.set('excludeDistributors', state.excludedDistributors.join(','));
  }
  if (state.territories && state.territories.length > 0) {
    params.set('territories', state.territories.join(','));
  }
  if (state.txTypes && (state.txTypes.length !== 2 || !state.txTypes.includes('Sales') || !state.txTypes.includes('Return Sales'))) {
    params.set('txTypes', state.txTypes.join(','));
  }
  if (state.brands && state.brands.length > 0) {
    params.set('brands', state.brands.join(','));
  }
  if (state.items && state.items.length > 0) {
    params.set('items', state.items.join(','));
  }
  if (state.drill && state.drill.length > 0) {
    params.set('drill', JSON.stringify(state.drill));
  }
  if (state.driverLevel && state.driverLevel !== 'subtype') {
    params.set('dlv', state.driverLevel);
  }
  if (state.showReturns) {
    params.set('ret', '1');
  }
  if (state.heatmapMode && state.heatmapMode !== 'yoy') {
    params.set('hmm', state.heatmapMode);
  }
  return '#' + params.toString();
}

export function subscribeHash(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('hashchange', callback);
  window.addEventListener('popstate', callback);
  return () => {
    window.removeEventListener('hashchange', callback);
    window.removeEventListener('popstate', callback);
  };
}

export function getHashSnapshot(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hash;
}
