import { describe, expect, it } from 'vitest';
import {
  ALL_MONTHS,
  applyMonthFilterToPeriod,
  applyQuarterFilterToPeriod,
  availabilityFromPeriods,
  availableMonthsForQuarters,
  availableMonthsForYears,
  availableQuartersForYears,
  defaultSelection,
  prunePeriodSelection,
  resolvePeriod,
} from './periods';

describe('periods availability, cascading filters, and resolution', () => {
  it('builds ascending availability while ignoring non-finite values', () => {
    const av = availabilityFromPeriods([202609, NaN, 202507, Infinity, 202607, 202509, 202507]);
    expect(av.years).toEqual([2025, 2026]);
    expect(av.monthsByYear[2025]).toEqual([7, 9]);
    expect(av.monthsByYear[2026]).toEqual([7, 9]);
  });

  it('computes CY ∪ PY months and quarters and falls back to ALL_MONTHS when empty', () => {
    const av = availabilityFromPeriods([202501, 202503, 202507, 202603, 202610]);
    expect(availableMonthsForYears(av, 2026, 2025)).toEqual([1, 3, 7, 10]);
    expect(availableQuartersForYears(av, 2026, 2025)).toEqual([1, 3, 4]);
    expect(availableMonthsForQuarters(av, 2026, 2025, [1, 4])).toEqual([1, 3, 10]);
    expect(availableMonthsForYears(av, 2030, 2029)).toEqual(ALL_MONTHS);
  });

  it('cascades quarter changes into month filters and prunes across year changes', () => {
    const av = availabilityFromPeriods([202401, 202501, 202502, 202504, 202507, 202601, 202602, 202604]);
    let sel = defaultSelection(av);

    sel = applyMonthFilterToPeriod(av, sel, { mode: 'include', values: ['Jan', 'Jul'] });
    expect(sel.months).toEqual([1, 7]);

    // Restricting to Q1 (which has Jan and Feb) prunes Jul while keeping Jan selected
    sel = applyQuarterFilterToPeriod(av, sel, { mode: 'include', values: ['Q1'] });
    expect(sel.quarters).toEqual([1]);
    expect(sel.months).toEqual([1]);
    expect(sel.month).toBe(1);

    // Exclude intent is preserved when still valid in the target year pair
    const withExcl = applyMonthFilterToPeriod(av, defaultSelection(av), {
      mode: 'exclude',
      values: ['Jul'],
    });
    const pruned2025 = prunePeriodSelection(av, { ...withExcl, cyYear: 2025, pyYear: 2024 });
    expect(pruned2025.excludedMonths).toEqual([7]);

    // When a quarter only has 1 available month, pruning normalizes to ALL_CHECKED
    const singleMonthQ = availabilityFromPeriods([202501, 202507, 202601, 202607]);
    const selSingle = applyMonthFilterToPeriod(singleMonthQ, defaultSelection(singleMonthQ), {
      mode: 'include',
      values: ['Jan'],
    });
    const prunedSingle = applyQuarterFilterToPeriod(singleMonthQ, selSingle, {
      mode: 'include',
      values: ['Q1'],
    });
    expect(prunedSingle.months).toBeUndefined();
    expect(prunedSingle.month).toBeNull();
  });

  it('resolves LFL on/off, incomplete quarters, empty CY months, and non-consecutive labels', () => {
    const av = availabilityFromPeriods([
      202501, 202502, 202503, 202504, 202507, 202508, 202509, 202510, 202511, 202512,
      202601, 202603, 202604, 202610,
    ]);

    // Non-consecutive months label
    const multiM = resolvePeriod(av, {
      cyYear: 2026,
      pyYear: 2025,
      quarter: null,
      month: null,
      months: [1, 3, 4],
      likeForLike: true,
    });
    expect(multiM.complete).toBe(true);
    expect(multiM.cyLabel).toBe('Jan, Mar–Apr-26');
    expect(multiM.pyLabel).toBe('Jan, Mar–Apr-25');

    // Non-consecutive quarters label with LFL off vs on
    const qOff = resolvePeriod(av, {
      cyYear: 2026,
      pyYear: 2025,
      quarter: null,
      month: null,
      quarters: [1, 4],
      likeForLike: false,
    });
    expect(qOff.complete).toBe(false);
    expect(qOff.cyMonths).toEqual([1, 3, 10]);
    expect(qOff.pyMonths).toEqual([1, 2, 3, 10, 11, 12]);
    expect(qOff.banner).toContain('like-for-like is off');

    // Empty CY month selection
    const emptyCy = resolvePeriod(av, {
      cyYear: 2026,
      pyYear: 2025,
      quarter: null,
      month: 7,
      likeForLike: true,
    });
    expect(emptyCy.cyPeriods).toEqual([]);
    expect(emptyCy.pyPeriods).toEqual([]);
    expect(emptyCy.complete).toBe(false);
    expect(emptyCy.banner).toContain('No 2026 data');
  });

  it('intersects CY ∩ PY by default for asymmetric years while allowing explicit CY-only quarter/month selections', () => {
    const av = {
      years: [2025, 2026],
      monthsByYear: {
        2025: [7, 8, 9, 10, 11, 12],
        2026: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      },
    };
    const def = defaultSelection(av);

    // Default unfiltered view intersects CY ∩ PY (Jul–Nov)
    const defRes = resolvePeriod(av, def);
    expect(defRes.cyMonths).toEqual([7, 8, 9, 10, 11]);
    expect(defRes.pyMonths).toEqual([7, 8, 9, 10, 11]);
    expect(defRes.complete).toBe(false);
    expect(defRes.banner).toBe('Comparing Jul–Nov-26 vs Jul–Nov-25 (like-for-like)');

    // Explicit Q1
    const q1 = resolvePeriod(av, { ...def, quarters: [1] });
    expect(q1.cyMonths).toEqual([1, 2, 3]);
    expect(q1.complete).toBe(false);
    expect(q1.cyLabel).toBe('Q1-26');
    expect(q1.banner).toContain('no 2025 data for Jan–Mar');

    // Explicit Q1 + Q2
    const q1q2 = resolvePeriod(av, { ...def, quarters: [1, 2] });
    expect(q1q2.cyMonths).toEqual([1, 2, 3, 4, 5, 6]);
    expect(q1q2.complete).toBe(false);
    expect(q1q2.cyLabel).toBe('Q1–Q2-26');
    expect(q1q2.banner).toContain('no 2025 data for Jan–Jun');

    // Explicit mixed Q1 + Q3
    const q1q3 = resolvePeriod(av, { ...def, quarters: [1, 3] });
    expect(q1q3.cyMonths).toEqual([1, 2, 3, 7, 8, 9]);
    expect(q1q3.complete).toBe(false);
    expect(q1q3.banner).toContain('no 2025 data for Jan–Mar');

    // Explicit mixed Q1 + Q4 (partial Q4)
    const q1q4 = resolvePeriod(av, { ...def, quarters: [1, 4] });
    expect(q1q4.cyMonths).toEqual([1, 2, 3, 10, 11]);
    expect(q1q4.complete).toBe(false);
    expect(q1q4.banner).toContain('like-for-like');
    expect(q1q4.banner).toContain('no 2025 data for Jan–Mar');

    // Explicit Q3 (complete overlap)
    const q3 = resolvePeriod(av, { ...def, quarters: [3] });
    expect(q3.cyMonths).toEqual([7, 8, 9]);
    expect(q3.complete).toBe(true);
    expect(q3.banner).toBe('Comparing Q3-26 vs Q3-25 (all 3 months)');

    // Explicit Q4 (partial overlap, Oct–Nov LFL)
    const q4 = resolvePeriod(av, { ...def, quarters: [4] });
    expect(q4.cyMonths).toEqual([10, 11]);
    expect(q4.complete).toBe(false);
    expect(q4.banner).toBe('Comparing Oct–Nov-26 vs Oct–Nov-25 (like-for-like)');

    // Explicit single CY-only month (Jan)
    const jan = resolvePeriod(av, { ...def, month: 1 });
    expect(jan.cyMonths).toEqual([1]);
    expect(jan.complete).toBe(false);
    expect(jan.banner).toBe('Comparing Jan-26 vs Jan-25 – no 2025 data for Jan');

    // Default with LFL off shows all available CY months vs full year PY
    const lflOff = resolvePeriod(av, { ...def, likeForLike: false });
    expect(lflOff.cyMonths).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(lflOff.pyMonths).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(lflOff.complete).toBe(false);
    expect(lflOff.banner).toContain('like-for-like is off');
  });
});
