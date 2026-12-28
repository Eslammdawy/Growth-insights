/**
 * Period logic: years / quarters / months derived from the numeric YYYYMM `Date` column.
 */
import {
  ALL_CHECKED,
  CheckboxFilterState,
  pruneCheckboxFilter,
  resolveCheckboxFilter,
} from './checkboxFilter';

export const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const ALL_QUARTERS = [1, 2, 3, 4];

export const yearOf = (yyyymm: number) => Math.floor(yyyymm / 100);
export const monthOf = (yyyymm: number) => yyyymm % 100;
export const quarterOfMonth = (month: number) => Math.ceil(month / 3);
export const quarterMonths = (q: number | null): number[] => (q === null ? ALL_MONTHS : [3 * q - 2, 3 * q - 1, 3 * q]);
export const yy = (year: number) => String(year % 100).padStart(2, '0');

export const quarterLabel = (q: number): string => `Q${q}`;

export function parseQuarterLabel(s: string): number | null {
  const m = /^q?([1-4])$/i.exec(s.trim());
  return m ? Number(m[1]) : null;
}

export const monthLabel = (m: number): string => MONTH_ABBR[m - 1] ?? '';

export function parseMonthLabel(s: string): number | null {
  const t = s.trim();
  const idx = MONTH_ABBR.findIndex((abbr) => abbr.toLowerCase() === t.toLowerCase());
  if (idx >= 0) return idx + 1;
  const m = /^([1-9]|1[0-2])$/.exec(t);
  return m ? Number(m[1]) : null;
}

/** Months (1..12) available per year. */
export interface PeriodAvailability {
  years: number[]; // ascending
  monthsByYear: Record<number, number[]>; // ascending months
}

export function availabilityFromPeriods(periods: Iterable<number>): PeriodAvailability {
  const by: Record<number, Set<number>> = {};
  for (const p of periods) {
    if (!Number.isFinite(p)) continue;
    const y = yearOf(p);
    (by[y] ??= new Set()).add(monthOf(p));
  }
  const years = Object.keys(by)
    .map(Number)
    .sort((a, b) => a - b);
  const monthsByYear: Record<number, number[]> = {};
  for (const y of years) monthsByYear[y] = [...by[y]].sort((a, b) => a - b);
  return { years, monthsByYear };
}

/** Sorted ascending union of months (1..12) present in either CY or PY; falls back to ALL_MONTHS if empty. */
export function availableMonthsForYears(
  av: PeriodAvailability,
  cyYear: number,
  pyYear: number,
): number[] {
  const union = new Set<number>([
    ...(av.monthsByYear[cyYear] ?? []),
    ...(av.monthsByYear[pyYear] ?? []),
  ]);
  const sorted = [...union].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : ALL_MONTHS;
}

/** Sorted unique quarters (1..4) having at least one month in CY ∪ PY. */
export function availableQuartersForYears(
  av: PeriodAvailability,
  cyYear: number,
  pyYear: number,
): number[] {
  const qs = new Set(availableMonthsForYears(av, cyYear, pyYear).map(quarterOfMonth));
  return ALL_QUARTERS.filter((q) => qs.has(q));
}

/** Months in CY ∪ PY belonging to the active quarters (all CY ∪ PY months when activeQuarters is empty). */
export function availableMonthsForQuarters(
  av: PeriodAvailability,
  cyYear: number,
  pyYear: number,
  activeQuarters: readonly number[],
): number[] {
  const months = availableMonthsForYears(av, cyYear, pyYear);
  if (activeQuarters.length === 0) return months;
  const qSet = new Set(activeQuarters);
  return months.filter((m) => qSet.has(quarterOfMonth(m)));
}

export interface PeriodSelection {
  cyYear: number;
  pyYear: number;
  quarter: number | null; // null = All Qs (1..12), 1..4 = Q1..Q4
  month: number | null; // optional single month within the quarter (or full year)
  quarters?: number[]; // multi-select included quarters (omitted when empty / All)
  excludedQuarters?: number[]; // multi-select excluded quarters (omitted when empty)
  months?: number[]; // multi-select included months (omitted when empty / All)
  excludedMonths?: number[]; // multi-select excluded months (omitted when empty)
  likeForLike: boolean;
}

/** Default selection: latest year = CY, prior year = PY, All Qs / All months with like-for-like ON. */
export function defaultSelection(av: PeriodAvailability): PeriodSelection {
  const cyYear = av.years[av.years.length - 1] ?? new Date().getFullYear();
  return { cyYear, pyYear: cyYear - 1, quarter: null, month: null, likeForLike: true };
}

export function quarterFilterState(sel: PeriodSelection): CheckboxFilterState {
  if (sel.quarters && sel.quarters.length > 0) {
    return { mode: 'include', values: sel.quarters.map(quarterLabel) };
  }
  if (sel.excludedQuarters && sel.excludedQuarters.length > 0) {
    return { mode: 'exclude', values: sel.excludedQuarters.map(quarterLabel) };
  }
  if (sel.quarter !== null) {
    return { mode: 'include', values: [quarterLabel(sel.quarter)] };
  }
  return ALL_CHECKED;
}

export function monthFilterState(sel: PeriodSelection): CheckboxFilterState {
  if (sel.months && sel.months.length > 0) {
    return { mode: 'include', values: sel.months.map(monthLabel) };
  }
  if (sel.excludedMonths && sel.excludedMonths.length > 0) {
    return { mode: 'exclude', values: sel.excludedMonths.map(monthLabel) };
  }
  if (sel.month !== null) {
    return { mode: 'include', values: [monthLabel(sel.month)] };
  }
  return ALL_CHECKED;
}

function unpackNumFilter(
  state: CheckboxFilterState,
  parse: (s: string) => number | null,
): { include: number[]; exclude: number[]; single: number | null } {
  const nums = [...new Set(state.values.map(parse).filter((n): n is number => n !== null))].sort(
    (a, b) => a - b,
  );
  if (state.mode === 'include') {
    return { include: nums, exclude: [], single: nums.length === 1 ? nums[0] : null };
  }
  return { include: [], exclude: nums, single: null };
}

export function buildPeriodSelection(
  base: Pick<PeriodSelection, 'cyYear' | 'pyYear' | 'likeForLike'>,
  qState: CheckboxFilterState,
  mState: CheckboxFilterState,
): PeriodSelection {
  const qUnpacked = unpackNumFilter(qState, parseQuarterLabel);
  const mUnpacked = unpackNumFilter(mState, parseMonthLabel);
  const out: PeriodSelection = {
    cyYear: base.cyYear,
    pyYear: base.pyYear,
    quarter: qUnpacked.single,
    month: mUnpacked.single,
    likeForLike: base.likeForLike,
  };
  if (qUnpacked.include.length > 0) out.quarters = qUnpacked.include;
  if (qUnpacked.exclude.length > 0) out.excludedQuarters = qUnpacked.exclude;
  if (mUnpacked.include.length > 0) out.months = mUnpacked.include;
  if (mUnpacked.exclude.length > 0) out.excludedMonths = mUnpacked.exclude;
  return out;
}

/** Updates Quarters multi-select and cascades to prune existing Month include/exclude intent. */
export function applyQuarterFilterToPeriod(
  av: PeriodAvailability,
  sel: PeriodSelection,
  nextQ: CheckboxFilterState,
): PeriodSelection {
  const qOpts = availableQuartersForYears(av, sel.cyYear, sel.pyYear).map(quarterLabel);
  const prunedQ = pruneCheckboxFilter(nextQ, qOpts);
  const checkedQs = resolveCheckboxFilter(prunedQ, qOpts)
    .checked.map(parseQuarterLabel)
    .filter((q): q is number => q !== null);
  const mOpts = availableMonthsForQuarters(av, sel.cyYear, sel.pyYear, checkedQs).map(monthLabel);
  const prunedM = pruneCheckboxFilter(monthFilterState(sel), mOpts);
  return buildPeriodSelection(sel, prunedQ, prunedM);
}

/** Updates Months multi-select within the active Quarters scope. */
export function applyMonthFilterToPeriod(
  av: PeriodAvailability,
  sel: PeriodSelection,
  nextM: CheckboxFilterState,
): PeriodSelection {
  const qOpts = availableQuartersForYears(av, sel.cyYear, sel.pyYear).map(quarterLabel);
  const qState = pruneCheckboxFilter(quarterFilterState(sel), qOpts);
  const checkedQs = resolveCheckboxFilter(qState, qOpts)
    .checked.map(parseQuarterLabel)
    .filter((q): q is number => q !== null);
  const mOpts = availableMonthsForQuarters(av, sel.cyYear, sel.pyYear, checkedQs).map(monthLabel);
  const prunedM = pruneCheckboxFilter(nextM, mOpts);
  return buildPeriodSelection(sel, qState, prunedM);
}

/** Re-prunes Quarters and Months against availability (e.g. after CY/PY year changes). */
export function prunePeriodSelection(
  av: PeriodAvailability,
  sel: PeriodSelection,
): PeriodSelection {
  return applyQuarterFilterToPeriod(av, sel, quarterFilterState(sel));
}

export interface ResolvedPeriod {
  cyPeriods: number[]; // YYYYMM values included in CY
  pyPeriods: number[]; // YYYYMM values included in PY
  cyMonths: number[];
  pyMonths: number[];
  /** Months of the comparison shown on the month chart (union, ascending). */
  chartMonths: number[];
  complete: boolean; // CY has all months of the selection
  banner: string;
  cyLabel: string;
  pyLabel: string;
}

function groupConsecutiveRuns(nums: readonly number[]): [number, number][] {
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of sorted) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) {
      last[1] = n;
    } else {
      runs.push([n, n]);
    }
  }
  return runs;
}

function monthsRangeText(months: number[]): string {
  if (!months.length) return '';
  const runs = groupConsecutiveRuns(months);
  return runs
    .map(([start, end]) =>
      start === end
        ? MONTH_ABBR[start - 1]
        : `${MONTH_ABBR[start - 1]}–${MONTH_ABBR[end - 1]}`,
    )
    .join(', ');
}

function monthsLabel(months: number[], year: number): string {
  if (!months.length) return `– ${yy(year)}`;
  return `${monthsRangeText(months)}-${yy(year)}`;
}

function quartersLabel(quarters: number[] | null, year: number): string {
  if (quarters === null) return `FY-${yy(year)}`;
  if (!quarters.length) return `– ${yy(year)}`;
  const runs = groupConsecutiveRuns(quarters);
  const parts = runs.map(([start, end]) =>
    start === end ? `Q${start}` : `Q${start}–Q${end}`,
  );
  return `${parts.join(', ')}-${yy(year)}`;
}

export function resolvePeriod(av: PeriodAvailability, sel: PeriodSelection): ResolvedPeriod {
  const availAllMonths = availableMonthsForYears(av, sel.cyYear, sel.pyYear);
  const availQs = availableQuartersForYears(av, sel.cyYear, sel.pyYear);

  let activeQs: number[] | null = null;
  if (sel.quarters && sel.quarters.length > 0) {
    const valid = [...new Set(sel.quarters)].filter((q) => q >= 1 && q <= 4).sort((a, b) => a - b);
    activeQs = valid.length === 4 ? null : valid;
  } else if (sel.excludedQuarters && sel.excludedQuarters.length > 0) {
    const excludedQSet = new Set(sel.excludedQuarters);
    const remaining = availQs.filter((q) => !excludedQSet.has(q));
    activeQs = remaining.length === 4 ? null : remaining;
  } else if (sel.quarter !== null) {
    activeQs = [sel.quarter];
  }

  const scopeAvailMonths =
    activeQs === null
      ? availAllMonths
      : availAllMonths.filter((m) => activeQs.includes(quarterOfMonth(m)));

  let hasExplicitMonthFilter = false;
  let wanted: number[];
  if (sel.months && sel.months.length > 0) {
    hasExplicitMonthFilter = true;
    const validM = [...new Set(sel.months)].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);
    wanted =
      activeQs === null
        ? validM
        : validM.filter((m) => activeQs.includes(quarterOfMonth(m)));
  } else if (sel.excludedMonths && sel.excludedMonths.length > 0) {
    hasExplicitMonthFilter = true;
    const excludedMSet = new Set(sel.excludedMonths);
    wanted = scopeAvailMonths.filter((m) => !excludedMSet.has(m));
  } else if (sel.month !== null) {
    hasExplicitMonthFilter = true;
    wanted =
      activeQs === null || activeQs.includes(quarterOfMonth(sel.month)) ? [sel.month] : [];
  } else {
    wanted =
      activeQs === null
        ? ALL_MONTHS
        : [...new Set(activeQs.flatMap((q) => quarterMonths(q)))].sort((a, b) => a - b);
  }

  const cyAvail = new Set(av.monthsByYear[sel.cyYear] ?? []);
  const pyAvail = new Set(av.monthsByYear[sel.pyYear] ?? []);
  const hasExplicitPeriodFilter = activeQs !== null || hasExplicitMonthFilter;
  const rawCyMonths = wanted.filter((m) => cyAvail.has(m));
  let cyMonths: number[];
  if (!hasExplicitPeriodFilter && sel.likeForLike) {
    const overlapMonths = rawCyMonths.filter((m) => pyAvail.has(m));
    cyMonths = overlapMonths.length > 0 ? overlapMonths : rawCyMonths;
  } else {
    cyMonths = rawCyMonths;
  }
  const pyMonths = sel.likeForLike ? cyMonths : wanted;
  const cyComplete = wanted.length > 0 && cyMonths.length === wanted.length;
  const missingPyMonths = pyMonths.filter((m) => !pyAvail.has(m));
  const complete = cyComplete && missingPyMonths.length === 0;
  const missingPyText = missingPyMonths.length > 0 ? monthsRangeText(missingPyMonths) : '';
  const toP = (y: number, ms: number[]) => ms.map((m) => y * 100 + m);
  const scopeLabel = (y: number) => quartersLabel(activeQs, y);
  const fullScopeText =
    activeQs === null ? 'full year' : activeQs.length === 1 ? 'full quarter' : 'selected quarters';

  let banner: string;
  let cyLabel: string;
  let pyLabel: string;
  if (!cyMonths.length) {
    cyLabel = hasExplicitMonthFilter ? monthsLabel(wanted, sel.cyYear) : scopeLabel(sel.cyYear);
    pyLabel = hasExplicitMonthFilter ? monthsLabel(wanted, sel.pyYear) : scopeLabel(sel.pyYear);
    banner =
      `No ${sel.cyYear} data for ${cyLabel}` +
      (sel.likeForLike ? ' – like-for-like comparison is empty' : ` – comparing against ${pyLabel}`);
  } else if (hasExplicitMonthFilter) {
    if (cyComplete) {
      cyLabel = monthsLabel(wanted, sel.cyYear);
      pyLabel = monthsLabel(wanted, sel.pyYear);
      if (sel.likeForLike && missingPyText) {
        banner =
          wanted.length === 1
            ? `Comparing ${cyLabel} vs ${pyLabel} – no ${sel.pyYear} data for ${missingPyText}`
            : `Comparing ${cyLabel} vs ${pyLabel} (${wanted.length} months; no ${sel.pyYear} data for ${missingPyText})`;
      } else {
        banner =
          wanted.length === 1
            ? `Comparing ${cyLabel} vs ${pyLabel}`
            : `Comparing ${cyLabel} vs ${pyLabel} (${wanted.length} months)`;
      }
    } else if (sel.likeForLike) {
      cyLabel = monthsLabel(cyMonths, sel.cyYear);
      pyLabel = monthsLabel(cyMonths, sel.pyYear);
      banner = missingPyText
        ? `Comparing ${cyLabel} vs ${pyLabel} (like-for-like; no ${sel.pyYear} data for ${missingPyText})`
        : `Comparing ${cyLabel} vs ${pyLabel} (like-for-like)`;
    } else {
      cyLabel = monthsLabel(cyMonths, sel.cyYear);
      pyLabel = monthsLabel(wanted, sel.pyYear);
      banner = `Comparing ${cyLabel} vs ${pyLabel} – like-for-like is off`;
    }
  } else if (cyComplete) {
    cyLabel = scopeLabel(sel.cyYear);
    pyLabel = scopeLabel(sel.pyYear);
    banner =
      sel.likeForLike && missingPyText
        ? `Comparing ${cyLabel} vs ${pyLabel} – no ${sel.pyYear} data for ${missingPyText}`
        : `Comparing ${cyLabel} vs ${pyLabel} (all ${wanted.length} months)`;
  } else if (sel.likeForLike) {
    cyLabel = monthsLabel(cyMonths, sel.cyYear);
    pyLabel = monthsLabel(cyMonths, sel.pyYear);
    banner = missingPyText
      ? `Comparing ${cyLabel} vs ${pyLabel} (like-for-like; no ${sel.pyYear} data for ${missingPyText})`
      : `Comparing ${cyLabel} vs ${pyLabel} (like-for-like)`;
  } else {
    cyLabel = `${scopeLabel(sel.cyYear)} (${monthsLabel(cyMonths, sel.cyYear)} only)`;
    pyLabel = `${scopeLabel(sel.pyYear)} (${fullScopeText})`;
    banner = `Comparing ${cyLabel} vs ${pyLabel} – like-for-like is off`;
  }
  const chartMonths = [...new Set([...cyMonths, ...pyMonths])].sort((a, b) => a - b);
  return {
    cyPeriods: toP(sel.cyYear, cyMonths),
    pyPeriods: toP(sel.pyYear, pyMonths),
    cyMonths,
    pyMonths,
    chartMonths,
    complete,
    banner,
    cyLabel,
    pyLabel,
  };
}
