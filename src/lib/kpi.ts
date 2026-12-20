/**
 * Pure derivation helpers for the top KPI summary cards.
 * All percentage rounding aligns with `round0` in `format.ts` (0 decimals, symmetric half-up).
 */
import type { MonthPoint } from './aggregate';
import { round0 } from './format';
import {
  Growth,
  Metric,
  Sums,
  isZero,
  metricCells,
  metricPair,
  returnsRateForMetric,
  shareOfTotal,
} from './metrics';

/** Returns true when CY returns rate exceeds 1.25× PY rate and is at least 1%. */
export function isReturnsRateElevated(cyRatePct: number | null, pyRatePct: number | null): boolean {
  return cyRatePct !== null && pyRatePct !== null && cyRatePct > pyRatePct * 1.25 && cyRatePct >= 1;
}

export interface PortfolioShareSummary {
  cyShare: number;
  pyShare: number | null;
  deltaPp: number | null;
}

/**
 * Computes the filtered slice's share of the overall portfolio (`linesTotal`) for the active metric.
 * Returns `null` when no product filter (Line / Brand / Product) is active or CY portfolio total is zero.
 */
export function computePortfolioShare(
  totals: Sums,
  linesTotal: Sums,
  metric: Metric,
  hasProductFilter: boolean,
): PortfolioShareSummary | null {
  if (!hasProductFilter) return null;
  const { py, cy } = metricPair(totals, metric);
  const { py: totalPy, cy: totalCy } = metricPair(linesTotal, metric);
  const cyShare = shareOfTotal(cy, totalCy);
  if (cyShare === null) return null;
  const pyShare = shareOfTotal(py, totalPy);
  return {
    cyShare,
    pyShare,
    deltaPp: pyShare !== null ? (cyShare - pyShare) * 100 : null,
  };
}

export type MonthPaceKind = 'accelerating' | 'slowing' | 'on-pace';

export interface LatestMonthPace {
  label: string;
  growth: Growth;
  cy: number;
  py: number;
  pace: MonthPaceKind | null;
  activeMonthCount: number;
}

/**
 * Derives the latest active month's YoY growth and compares it against the full-period
 * YoY growth using a ±2pp deadband on 0-decimal rounded percentages.
 * Returns `null` when fewer than 2 active months are present.
 */
export function computeLatestMonthPace(
  months: MonthPoint[],
  periodGrowth: Growth,
  metric: Metric,
): LatestMonthPace | null {
  const activeMonths = months.filter((m) => {
    const { py, cy } = metricPair(m.sums, metric);
    return !isZero(py) || !isZero(cy);
  });
  if (activeMonths.length < 2) return null;

  const latest = activeMonths[activeMonths.length - 1];
  const latestCells = metricCells(latest.sums, metric);

  let pace: MonthPaceKind | null = null;
  if (
    (latestCells.growth.kind === 'pct' || latestCells.growth.kind === 'lost') &&
    (periodGrowth.kind === 'pct' || periodGrowth.kind === 'lost')
  ) {
    const latestPct = round0(latestCells.growth.value * 100);
    const periodPct = round0(periodGrowth.value * 100);
    const diff = latestPct - periodPct;
    if (diff >= 2) pace = 'accelerating';
    else if (diff <= -2) pace = 'slowing';
    else pace = 'on-pace';
  }

  return {
    label: latest.label,
    growth: latestCells.growth,
    cy: latestCells.cy,
    py: latestCells.py,
    pace,
    activeMonthCount: activeMonths.length,
  };
}

export interface MonthlyAvgDelta {
  avgDelta: number;
  monthCount: number;
}

/**
 * Computes average monthly YoY delta across active months (`!isZero(py) || !isZero(cy)`).
 * Returns `null` when fewer than 2 active months are present.
 */
export function computeMonthlyAvgDelta(
  months: MonthPoint[],
  totalDelta: number,
  metric: Metric,
): MonthlyAvgDelta | null {
  let monthCount = 0;
  for (const m of months) {
    const { py, cy } = metricPair(m.sums, metric);
    if (!isZero(py) || !isZero(cy)) monthCount++;
  }
  if (monthCount < 2) return null;
  return {
    avgDelta: totalDelta / monthCount,
    monthCount,
  };
}

export interface ReturnsSummary {
  available: boolean;
  cyRatePct: number | null;
  pyRatePct: number | null;
  deltaPp: number | null;
  elevated: boolean;
  cyGross: number;
  cyReturnsAbs: number;
  pyGross: number;
  pyReturnsAbs: number;
}

/**
 * Derives portfolio Returns Rate & Gross/Returns totals on the active metric.
 * Marks `elevated` when CY rate exceeds `1.25×` PY rate and is at least `1%`.
 */
export function computeReturnsSummary(
  totals: Sums,
  grossTotals: Sums | undefined,
  metric: Metric,
  bothTxTypesIncluded: boolean,
): ReturnsSummary {
  if (!bothTxTypesIncluded || !grossTotals) {
    return {
      available: false,
      cyRatePct: null,
      pyRatePct: null,
      deltaPp: null,
      elevated: false,
      cyGross: 0,
      cyReturnsAbs: 0,
      pyGross: 0,
      pyReturnsAbs: 0,
    };
  }

  const cyRatePct = returnsRateForMetric(totals, grossTotals, metric, 'cy');
  const pyRatePct = returnsRateForMetric(totals, grossTotals, metric, 'py');
  const { py: pyNet, cy: cyNet } = metricPair(totals, metric);
  const { py: pyGross, cy: cyGross } = metricPair(grossTotals, metric);
  const cyReturnsAbs = Math.max(0, cyGross - cyNet);
  const pyReturnsAbs = Math.max(0, pyGross - pyNet);
  const deltaPp = cyRatePct !== null && pyRatePct !== null ? cyRatePct - pyRatePct : null;
  const elevated = isReturnsRateElevated(cyRatePct, pyRatePct);

  return {
    available: true,
    cyRatePct,
    pyRatePct,
    deltaPp,
    elevated,
    cyGross,
    cyReturnsAbs,
    pyGross,
    pyReturnsAbs,
  };
}
