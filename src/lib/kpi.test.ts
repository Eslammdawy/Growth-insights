import { describe, expect, it } from 'vitest';
import type { MonthPoint } from './aggregate';
import {
  computeLatestMonthPace,
  computeMonthlyAvgDelta,
  computePortfolioShare,
  computeReturnsSummary,
} from './kpi';
import {
  Sums,
  growth,
  isRowReturnsFlagged,
  returnsRateForMetric,
} from './metrics';

const sums = (pyQ: number, pyV: number, cyQ: number, cyV: number): Sums => ({
  pyQ,
  pyV,
  cyQ,
  cyV,
});

const monthPt = (month: number, label: string, s: Sums): MonthPoint => ({
  month,
  label,
  sums: s,
});

describe('metric-aware returns helpers', () => {
  it('returnsRateForMetric calculates returns % separately for value and units across cy/py', () => {
    const net = sums(90, 9000, 80, 95000);
    const gross = sums(100, 10000, 100, 100000);

    // Value: CY (100000 - 95000) / 100000 = 5%, PY (10000 - 9000) / 10000 = 10%
    expect(returnsRateForMetric(net, gross, 'value', 'cy')).toBeCloseTo(5, 6);
    expect(returnsRateForMetric(net, gross, 'value', 'py')).toBeCloseTo(10, 6);

    // Units: CY (100 - 80) / 100 = 20%, PY (100 - 90) / 100 = 10%
    expect(returnsRateForMetric(net, gross, 'units', 'cy')).toBeCloseTo(20, 6);
    expect(returnsRateForMetric(net, gross, 'units', 'py')).toBeCloseTo(10, 6);

    // Missing or non-positive gross -> null
    expect(returnsRateForMetric(net, undefined, 'units', 'cy')).toBeNull();
    expect(returnsRateForMetric(net, sums(0, 0, 0, 0), 'value', 'cy')).toBeNull();
  });

  it('isRowReturnsFlagged respects active metric rate and 10,000 EGP gross floor', () => {
    const portfolioRate = 5.0; // threshold = 1.5 * 5 = 7.5%

    // Units rate = 10% (> 7.5%), Value rate = 2% (< 7.5%), CY Gross V = 15,000 (>= 10,000)
    const netHighUnitsLowValue = sums(100, 15000, 90, 14700);
    const grossHigh = sums(100, 15000, 100, 15000);
    expect(isRowReturnsFlagged(netHighUnitsLowValue, grossHigh, 'units', portfolioRate)).toBe(true);
    expect(isRowReturnsFlagged(netHighUnitsLowValue, grossHigh, 'value', portfolioRate)).toBe(false);

    // Below 10,000 EGP gross materiality floor -> never flagged even when rate > 7.5%
    const smallNet = sums(100, 5000, 80, 4000);
    const smallGross = sums(100, 5000, 100, 5000);
    expect(isRowReturnsFlagged(smallNet, smallGross, 'units', portfolioRate)).toBe(false);
    expect(isRowReturnsFlagged(smallNet, smallGross, 'value', portfolioRate)).toBe(false);

    // Missing portfolio rate / zero rate / undefined gross -> false
    expect(isRowReturnsFlagged(netHighUnitsLowValue, grossHigh, 'units', null)).toBe(false);
    expect(isRowReturnsFlagged(netHighUnitsLowValue, grossHigh, 'units', 0)).toBe(false);
    expect(isRowReturnsFlagged(netHighUnitsLowValue, undefined, 'units', portfolioRate)).toBe(false);
  });
});

describe('computePortfolioShare', () => {
  it('returns null when unfiltered or portfolio CY total is zero', () => {
    const totals = sums(50, 5000, 80, 8000);
    const linesTotal = sums(200, 20000, 250, 25000);

    expect(computePortfolioShare(totals, linesTotal, 'value', false)).toBeNull();
    expect(computePortfolioShare(totals, sums(200, 20000, 0, 0), 'value', true)).toBeNull();
  });

  it('computes positive and negative share shifts across metrics', () => {
    const linesTotal = sums(200, 20000, 250, 25000);

    // Value: PY 5k/20k = 25%, CY 10k/25k = 40% (+15pp)
    // Units: PY 60/200 = 30%, CY 50/250 = 20% (-10pp)
    const slice = sums(60, 5000, 50, 10000);

    const valShare = computePortfolioShare(slice, linesTotal, 'value', true);
    expect(valShare).not.toBeNull();
    expect(valShare!.cyShare).toBeCloseTo(0.4, 6);
    expect(valShare!.pyShare).toBeCloseTo(0.25, 6);
    expect(valShare!.deltaPp).toBeCloseTo(15, 6);

    const unitShare = computePortfolioShare(slice, linesTotal, 'units', true);
    expect(unitShare).not.toBeNull();
    expect(unitShare!.cyShare).toBeCloseTo(0.2, 6);
    expect(unitShare!.pyShare).toBeCloseTo(0.3, 6);
    expect(unitShare!.deltaPp).toBeCloseTo(-10, 6);

    // PY portfolio total = 0 -> pyShare & deltaPp are null while cyShare is still computed
    const cyOnlyShare = computePortfolioShare(
      sums(0, 0, 50, 10000),
      sums(0, 0, 250, 25000),
      'value',
      true,
    );
    expect(cyOnlyShare).toEqual({ cyShare: 0.4, pyShare: null, deltaPp: null });
  });
});

describe('computeLatestMonthPace', () => {
  it('returns null with fewer than 2 active months and ignores trailing empty months', () => {
    const singleActive = [
      monthPt(7, 'Jul', sums(100, 1000, 120, 1200)),
      monthPt(8, 'Aug', sums(0, 0, 0, 0)),
    ];
    expect(computeLatestMonthPace(singleActive, growth(1000, 1200), 'value')).toBeNull();

    const twoActivePlusEmpty = [
      monthPt(7, 'Jul', sums(100, 1000, 110, 1100)), // +10%
      monthPt(8, 'Aug', sums(100, 1000, 120, 1200)), // +20%
      monthPt(9, 'Sep', sums(0, 0, 0, 0)), // empty -> ignored
    ];
    const res = computeLatestMonthPace(twoActivePlusEmpty, growth(2000, 2300), 'value'); // period +15%
    expect(res).not.toBeNull();
    expect(res!.label).toBe('Aug');
    expect(res!.activeMonthCount).toBe(2);
    expect(res!.pace).toBe('accelerating');
  });

  it('classifies accelerating, slowing, and on-pace with a ±2pp deadband on 0-decimal percentages', () => {
    // Period growth = +15%
    const periodG = growth(1000, 1150);

    // Latest = +16.4% (rounds to +16%, diff = +1pp < 2pp -> on-pace)
    const onPaceMonths = [
      monthPt(1, 'Jan', sums(10, 500, 11, 568)),
      monthPt(2, 'Feb', sums(10, 500, 12, 582)),
    ];
    expect(computeLatestMonthPace(onPaceMonths, periodG, 'value')?.pace).toBe('on-pace');

    // Latest = +17.0% (diff = +2pp -> accelerating)
    const accelMonths = [
      monthPt(1, 'Jan', sums(10, 500, 11, 565)),
      monthPt(2, 'Feb', sums(10, 500, 12, 585)),
    ];
    expect(computeLatestMonthPace(accelMonths, periodG, 'value')?.pace).toBe('accelerating');

    // Latest = +12.6% (rounds to +13%, diff = -2pp -> slowing)
    const slowMonths = [
      monthPt(1, 'Jan', sums(10, 500, 12, 587)),
      monthPt(2, 'Feb', sums(10, 500, 11, 563)),
    ];
    expect(computeLatestMonthPace(slowMonths, periodG, 'value')?.pace).toBe('slowing');

    // Latest month is New (PY = 0) -> pace is null
    const newLatest = [
      monthPt(1, 'Jan', sums(10, 500, 11, 550)),
      monthPt(2, 'Feb', sums(0, 0, 5, 250)),
    ];
    const newPace = computeLatestMonthPace(newLatest, periodG, 'value');
    expect(newPace?.growth.kind).toBe('new');
    expect(newPace?.pace).toBeNull();
  });
});

describe('computeMonthlyAvgDelta', () => {
  it('returns null for fewer than 2 active months and divides by active months otherwise', () => {
    expect(
      computeMonthlyAvgDelta(
        [monthPt(1, 'Jan', sums(10, 100, 20, 200)), monthPt(2, 'Feb', sums(0, 0, 0, 0))],
        100,
        'value',
      ),
    ).toBeNull();

    const months = [
      monthPt(1, 'Jan', sums(10, 100, 20, 200)),
      monthPt(2, 'Feb', sums(0, 0, 0, 0)),
      monthPt(3, 'Mar', sums(30, 300, 50, 500)),
    ];
    expect(computeMonthlyAvgDelta(months, 300, 'value')).toEqual({
      avgDelta: 150,
      monthCount: 2,
    });
    expect(computeMonthlyAvgDelta(months, 30, 'units')).toEqual({
      avgDelta: 15,
      monthCount: 2,
    });
  });
});

describe('computeReturnsSummary', () => {
  it('returns unavailable summary when Return Sales is excluded or grossTotals is missing', () => {
    const net = sums(100, 10000, 120, 12000);
    const gross = sums(100, 10000, 120, 12000);

    expect(computeReturnsSummary(net, gross, 'value', false)).toEqual({
      available: false,
      cyRatePct: null,
      pyRatePct: null,
      deltaPp: null,
      elevated: false,
      cyGross: 0,
      cyReturnsAbs: 0,
      pyGross: 0,
      pyReturnsAbs: 0,
    });
    expect(computeReturnsSummary(net, undefined, 'units', true).available).toBe(false);
  });

  it('tracks metric-specific rates, deltaPp, and >1.25x elevated flag (with >=1% guard)', () => {
    // Value: PY 4% (400/10k), CY 6% (600/10k) -> 6 > 4*1.25 (5) && 6 >= 1 => elevated
    // Units: PY 10% (10/100), CY 5% (5/100) => not elevated
    const net = sums(90, 9600, 95, 9400);
    const gross = sums(100, 10000, 100, 10000);

    const valRet = computeReturnsSummary(net, gross, 'value', true);
    expect(valRet.available).toBe(true);
    expect(valRet.cyRatePct).toBeCloseTo(6, 6);
    expect(valRet.pyRatePct).toBeCloseTo(4, 6);
    expect(valRet.deltaPp).toBeCloseTo(2, 6);
    expect(valRet.elevated).toBe(true);
    expect(valRet.cyGross).toBe(10000);
    expect(valRet.cyReturnsAbs).toBe(600);

    const unitRet = computeReturnsSummary(net, gross, 'units', true);
    expect(unitRet.cyRatePct).toBeCloseTo(5, 6);
    expect(unitRet.pyRatePct).toBeCloseTo(10, 6);
    expect(unitRet.deltaPp).toBeCloseTo(-5, 6);
    expect(unitRet.elevated).toBe(false);
    expect(unitRet.cyGross).toBe(100);
    expect(unitRet.cyReturnsAbs).toBe(5);

    // Tiny rate below 1% (e.g. PY 0.2%, CY 0.8%) is NOT flagged elevated despite > 1.25x
    const tinyRet = computeReturnsSummary(
      sums(998, 99800, 992, 99200),
      sums(1000, 100000, 1000, 100000),
      'value',
      true,
    );
    expect(tinyRet.cyRatePct).toBeCloseTo(0.8, 6);
    expect(tinyRet.elevated).toBe(false);

    // Zero PY gross -> pyRatePct & deltaPp are null, elevated is false
    const noPyRet = computeReturnsSummary(
      sums(0, 0, 90, 9000),
      sums(0, 0, 100, 10000),
      'value',
      true,
    );
    expect(noPyRet.cyRatePct).toBeCloseTo(10, 6);
    expect(noPyRet.pyRatePct).toBeNull();
    expect(noPyRet.deltaPp).toBeNull();
    expect(noPyRet.elevated).toBe(false);
  });
});
