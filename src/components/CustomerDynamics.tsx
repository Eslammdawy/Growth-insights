import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileSpreadsheet,
  Filter,
  Loader2,
  Package,
  RotateCcw,
  Sparkles,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { GroupRow, ItemTarget } from '../lib/aggregate';
import { exportDefectorWatchlistToExcel } from '../lib/exportExcel';
import { fmtGrowth, fmtMetric, fmtPct, fmtPp, fmtSigned } from '../lib/format';
import {
  ACTIVE_OTHER_PERIOD_LABEL,
  CUSTOMER_SEGMENTS,
  CUSTOMER_SEGMENT_LABEL,
  CustomerSegment,
  METRIC_LABEL,
  activeOtherPeriodMonths,
  classifyCustomerSegment,
  computeCustomerInsightsForMetric,
  contributionPp,
  deriveRow,
  formatActiveOtherPeriodTooltip,
  growth,
  isZero,
  metricPair,
} from '../lib/metrics';
import {
  ALL_CHECKED,
  CheckboxFilterState,
  isSameCheckboxFilterState,
  pruneCheckboxFilter,
  resolveCheckboxFilter,
  summarizeNames,
} from '../lib/checkboxFilter';
import { StatusFilter, useDashboardStore } from '../store/useDashboardStore';
import { CheckboxMultiSelect } from './CheckboxMultiSelect';
import { KpiInfoTooltip } from './KpiInfoTooltip';

const SEGMENT_BADGE: Record<CustomerSegment, string> = {
  new: 'bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300',
  growing:
    'bg-emerald-500/15 text-emerald-800 ring-1 ring-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300',
  stable:
    'bg-sky-500/15 text-sky-800 ring-1 ring-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300',
  declining:
    'bg-orange-500/15 text-orange-800 ring-1 ring-orange-500/30 dark:bg-orange-500/20 dark:text-orange-300',
  lost: 'bg-rose-500/15 text-rose-800 ring-1 ring-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300',
};

export const CustomerDynamics: React.FC = () => {
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [subTypeFilter, setSubTypeFilter] = useState<CheckboxFilterState>(ALL_CHECKED);
  const [expandedDefectors, setExpandedDefectors] = useState<Set<string>>(() => new Set());
  const targets = useRef(new Map<string, ItemTarget>());

  useEffect(() => {
    const onExpand = () => setOpen(true);
    window.addEventListener('expand-customer-dynamics', onExpand);
    return () => window.removeEventListener('expand-customer-dynamics', onExpand);
  }, []);

  const {
    result,
    metric,
    itemsByRow,
    fetchItems,
    addDrillRow,
    drill,
    resetFilters,
    customerStatusFilter,
    setCustomerStatusFilter,
    analyzing,
  } = useDashboardStore(
    useShallow((s) => ({
      result: s.result,
      metric: s.metric,
      itemsByRow: s.itemsByRow,
      fetchItems: s.fetchItems,
      addDrillRow: s.addDrillRow,
      drill: s.drill,
      resetFilters: s.resetFilters,
      customerStatusFilter: s.customerStatusFilter,
      setCustomerStatusFilter: s.setCustomerStatusFilter,
      analyzing: s.analyzing,
    }))
  );

  const customerRows = result?.levels.customer ?? [];

  // Re-fetch expanded defector items when analysis refreshes (only for rows present in current slice)
  const activeCustomerIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of customerRows) ids.add(r.id);
    return ids;
  }, [customerRows]);

  useEffect(() => {
    for (const key of expandedDefectors) {
      if (!activeCustomerIds.has(key)) continue;
      const t = targets.current.get(key);
      if (t && itemsByRow[key] === undefined) {
        void fetchItems(key, t);
      }
    }
  }, [expandedDefectors, activeCustomerIds, itemsByRow, fetchItems]);

  const toggleDefector = useCallback((row: GroupRow) => {
    const key = row.id;
    const target: ItemTarget = { level: 'customer', value: row.value };
    targets.current.set(key, target);
    setExpandedDefectors((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  /** Customer counts per primary SubType (respects the global filters already applied to the result). */
  const subTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of customerRows) {
      const st = r.subType || 'Unassigned';
      counts[st] = (counts[st] ?? 0) + 1;
    }
    return counts;
  }, [customerRows]);

  const subTypeOptions = useMemo(
    () =>
      Object.keys(subTypeCounts).sort(
        (a, b) => subTypeCounts[b] - subTypeCounts[a] || a.localeCompare(b)
      ),
    [subTypeCounts]
  );

  // Preserve exclude/include intent when global filters change the available SubTypes
  useEffect(() => {
    setSubTypeFilter((prev) => {
      const next = pruneCheckboxFilter(prev, subTypeOptions);
      return isSameCheckboxFilterState(prev, next) ? prev : next;
    });
  }, [subTypeOptions]);

  const subTypeResolved = useMemo(
    () => resolveCheckboxFilter(subTypeFilter, subTypeOptions),
    [subTypeFilter, subTypeOptions]
  );

  /** True when the local SubType filter actually narrows the customer list. */
  const subTypeFilterActive = subTypeResolved.isActive;

  const filteredCustomerRows = useMemo(() => {
    if (!subTypeFilterActive) return customerRows;
    return customerRows.filter((r) => subTypeResolved.checkedSet.has(r.subType || 'Unassigned'));
  }, [customerRows, subTypeResolved, subTypeFilterActive]);

  const ci = useMemo(() => {
    if (!result) return null;
    if (!subTypeFilterActive) {
      return result.customerInsights.byMetric[metric];
    }
    return computeCustomerInsightsForMetric(filteredCustomerRows, metric);
  }, [result, subTypeFilterActive, filteredCustomerRows, metric]);

  const effectiveTotalPy = useMemo(() => {
    if (!subTypeFilterActive) {
      return result ? (metric === 'units' ? result.totals.pyQ : result.totals.pyV) : 0;
    }
    return filteredCustomerRows.reduce((sum, r) => {
      const { py } = metricPair(r.sums, metric);
      return sum + py;
    }, 0);
  }, [result, subTypeFilterActive, filteredCustomerRows, metric]);

  const subTypeNoticeList =
    subTypeResolved.displayMode === 'exclude'
      ? subTypeResolved.excluded
      : subTypeResolved.checked;
  const subTypeSummary = useMemo(
    () => summarizeNames(subTypeNoticeList, 2),
    [subTypeNoticeList]
  );

  const defectors = useMemo(() => {
    if (!result) return [];
    return filteredCustomerRows
      .filter((r) => classifyCustomerSegment(r.sums, metric) === 'lost')
      .map((r) => {
        const { py } = metricPair(r.sums, metric);
        return {
          row: r,
          pyVal: py,
          contribPp: contributionPp(-py, effectiveTotalPy),
        };
      })
      .filter((x) => x.pyVal > 0 && !isZero(x.pyVal))
      .sort((a, b) => b.pyVal - a.pyVal)
      .slice(0, 10);
  }, [result, filteredCustomerRows, metric, effectiveTotalPy]);

  const handleSegmentClick = (seg: CustomerSegment) => {
    const nextFilter: StatusFilter = customerStatusFilter === seg ? 'all' : seg;
    setCustomerStatusFilter(nextFilter);
    window.dispatchEvent(new CustomEvent('expand-level', { detail: 'customer' }));
    requestAnimationFrame(() => {
      const el = document.getElementById('table-customer');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleExportWatchlist = useCallback(() => {
    if (!result || defectors.length === 0) return;
    exportDefectorWatchlistToExcel({
      customers: defectors.map((d) => {
        const entry = itemsByRow[d.row.id];
        return {
          row: d.row,
          pyVal: d.pyVal,
          contribPp: d.contribPp,
          items: Array.isArray(entry) ? entry : undefined,
        };
      }),
      period: result.period,
      metric,
    });
  }, [result, defectors, itemsByRow, metric]);

  if (!result || !ci) return null;

  const activeGrowth = growth(ci.active.pyCount, ci.active.cyCount);
  const avgGrowth = growth(ci.avgPerActive.py, ci.avgPerActive.cy);
  const totalCustCount = ci.active.totalCount;

  return (
    <div
      aria-label="Customer Retention & Lifecycle Cohorts"
      className={`glass-panel relative flex flex-col rounded-2xl border border-fuchsia-200/70 dark:border-slate-800/80 transition-opacity duration-200 ${
        analyzing ? 'pointer-events-none opacity-60' : 'opacity-100'
      }`}
    >
      <div className="h-1.5 w-full rounded-t-2xl bg-gradient-to-r from-fuchsia-500 via-purple-500 to-indigo-500" />

      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fuchsia-200/60 bg-gradient-to-r from-fuchsia-50/80 via-purple-50/40 to-white/90 px-3.5 py-2.5 dark:border-slate-800/80 dark:from-fuchsia-950/50 dark:via-slate-900/90 dark:to-slate-900/90">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={open ? 'customer-dynamics-body' : undefined}
            title={open ? 'Collapse Customer Dynamics' : 'Expand Customer Dynamics'}
            className="rounded-lg p-1 text-fuchsia-600 hover:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:hover:bg-slate-800"
          >
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-purple-600 px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-white shadow-sm">
            <Users className="h-3.5 w-3.5" />
            Customer Dynamics
          </span>
          <span className="hidden text-xs font-medium text-slate-600 dark:text-slate-300 sm:inline">
            Growth Share · Lifecycle Segments · Defector Watchlist
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* SubType Filter (local checkbox filter, matches each customer's primary SubType) */}
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
            <CheckboxMultiSelect
              label="SubType"
              scopeBadge="Customer Dynamics"
              options={subTypeOptions}
              value={subTypeFilter}
              onChange={setSubTypeFilter}
              placeholder="All SubTypes"
              placeholderCount={customerRows.length}
              optionCounts={subTypeCounts}
              accent="fuchsia"
              align="right"
              ariaLabel="Filter customer dynamics by SubType"
            />
          </div>

          {customerStatusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setCustomerStatusFilter('all')}
              className="rounded-xl bg-fuchsia-500/15 px-2.5 py-1 text-xs font-semibold text-fuchsia-800 hover:bg-fuchsia-500/25 dark:text-fuchsia-200"
            >
              Clear segment filter ({CUSTOMER_SEGMENT_LABEL[customerStatusFilter as CustomerSegment] ?? customerStatusFilter})
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="rounded-xl bg-fuchsia-500/10 px-2.5 py-1 text-xs font-semibold text-fuchsia-700 hover:bg-fuchsia-500/20 dark:text-fuchsia-300"
          >
            {open ? 'Hide dynamics' : 'Show dynamics'}
          </button>
        </div>
      </div>

      <p className="sr-only">
        Customer dynamics for {METRIC_LABEL[metric]}
        {subTypeFilterActive
          ? subTypeResolved.displayMode === 'exclude'
            ? ` (Excluding SubType: ${subTypeResolved.excluded.join(', ')})`
            : ` (SubType: ${subTypeResolved.checked.join(', ')})`
          : ''}
        : Active customers PY {ci.active.pyCount} to CY {ci.active.cyCount}.
        Retained Growth Share {fmtPct(ci.retainedGrowthShare, true)}, New Customer Growth Share {fmtPct(ci.newGrowthShare, true)}.
      </p>

      {open && (
        <div id="customer-dynamics-body" className="space-y-3.5 p-3.5">
          {/* Active SubType filter notice banner */}
          {subTypeFilterActive && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/70 px-3 py-1.5 text-xs text-fuchsia-950 dark:border-fuchsia-900/50 dark:bg-fuchsia-950/30 dark:text-fuchsia-200">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-600 dark:text-slate-400">
                  {subTypeResolved.displayMode === 'exclude'
                    ? 'Excluding SubType:'
                    : 'Filtered by SubType:'}
                </span>
                <span
                  className="rounded-lg bg-fuchsia-500/15 px-2 py-0.5 font-extrabold text-fuchsia-700 dark:text-fuchsia-300"
                  title={subTypeNoticeList.join(', ')}
                >
                  {subTypeSummary}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  ({filteredCustomerRows.length.toLocaleString('en-US')} customers · {ci.active.cyCount.toLocaleString('en-US')} active in CY)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubTypeFilter(ALL_CHECKED)}
                className="inline-flex items-center gap-1 text-xs font-bold text-fuchsia-700 hover:underline dark:text-fuchsia-300"
              >
                <X className="h-3 w-3" />
                Show all SubTypes
              </button>
            </div>
          )}

          {totalCustCount === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-slate-200/70 p-6 text-center dark:border-slate-800/80">
              <Users className="h-7 w-7 text-slate-400 dark:text-slate-500" />
              <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                No customer activity matches the current filters
                {subTypeFilterActive
                  ? subTypeResolved.displayMode === 'exclude'
                    ? ` when excluding SubType "${subTypeSummary}"`
                    : ` for SubType "${subTypeSummary}"`
                  : ''}
                .
              </p>
              {subTypeFilterActive ? (
                <button
                  type="button"
                  onClick={() => setSubTypeFilter(ALL_CHECKED)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Show all SubTypes
                </button>
              ) : drill.length > 0 ? (
                <button
                  type="button"
                  onClick={() => startTransition(() => resetFilters())}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset filters
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {/* 1. Retention & Active Base KPI Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {/* Active Customers */}
                <div className="relative rounded-xl border border-indigo-200/70 bg-white/80 p-2.5 shadow-sm hover:z-30 focus-within:z-30 dark:border-slate-800 dark:bg-slate-900/70">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Active Customers
                    </div>
                    <KpiInfoTooltip
                      id="kpi-tip-active-customers"
                      title="Active Customers"
                      meaning="Distinct customers with positive net purchases (CY > 0) in the selected period. Retained accounts bought in both PY and CY."
                      formula="CY Active = Count(CY > 0) · YoY % = (CY Active − PY Active) ÷ PY Active"
                      alignClass="left-0"
                    />
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 tabular-nums">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {ci.active.cyCount.toLocaleString('en-US')}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        ci.active.cyCount >= ci.active.pyCount
                          ? 'text-up dark:text-up-light'
                          : 'text-down dark:text-down-light'
                      }`}
                    >
                      {fmtGrowth(activeGrowth)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    PY: {ci.active.pyCount.toLocaleString('en-US')} · Retained: {ci.active.bothCount.toLocaleString('en-US')}
                  </div>
                </div>

                {/* Avg per Active Customer */}
                <div className="relative rounded-xl border border-indigo-200/70 bg-white/80 p-2.5 shadow-sm hover:z-30 focus-within:z-30 dark:border-slate-800 dark:bg-slate-900/70">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Avg / Active ({METRIC_LABEL[metric]})
                    </div>
                    <KpiInfoTooltip
                      id="kpi-tip-avg-active"
                      title={`Avg / Active (${METRIC_LABEL[metric]})`}
                      meaning={`Average ${metric === 'units' ? 'units' : 'sales value'} per active customer — shows whether average account spend/volume is expanding or shrinking.`}
                      formula={`CY Avg = Total CY ${METRIC_LABEL[metric]} ÷ CY Active Customers (PY Avg = Total PY ÷ PY Active)`}
                      alignClass="right-0 sm:right-0 lg:left-0"
                    />
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 tabular-nums">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {fmtMetric(ci.avgPerActive.cy, metric, false)}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        (ci.avgPerActive.cy ?? 0) >= (ci.avgPerActive.py ?? 0)
                          ? 'text-up dark:text-up-light'
                          : 'text-down dark:text-down-light'
                      }`}
                    >
                      {fmtGrowth(avgGrowth)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    PY: {fmtMetric(ci.avgPerActive.py, metric, false)}
                  </div>
                </div>

                {/* Retained Growth Share */}
                {(() => {
                  const isRetainedPos = (ci.retainedGrowthShare ?? 0) >= 0;
                  return (
                    <div
                      className={`relative rounded-xl border p-2.5 shadow-sm hover:z-30 focus-within:z-30 ${
                        isRetainedPos
                          ? 'border-emerald-500/30 bg-emerald-500/[0.04] dark:border-emerald-500/20 dark:bg-emerald-950/20'
                          : 'border-rose-500/30 bg-rose-500/[0.04] dark:border-rose-500/20 dark:bg-rose-950/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div
                          className={`text-[10px] font-extrabold uppercase tracking-wider ${
                            isRetainedPos
                              ? 'text-emerald-800 dark:text-emerald-300'
                              : 'text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          Retained Growth Share
                        </div>
                        <KpiInfoTooltip
                          id="kpi-tip-retained-growth-share"
                          title="Retained Growth Share"
                          meaning={`Share of total YoY growth rate contributed by continuing and lost accounts (including expansion, contraction, and churn).`}
                          formula="Retained Share = (Σ CY Retained − Σ PY Base) ÷ |Σ PY Base| = NRR − 100% · Identity: Retained + New = Total YoY Growth %"
                          alignClass="left-0 sm:left-0 lg:right-0"
                          iconToneClass={
                            isRetainedPos
                              ? 'text-emerald-600/70 hover:bg-emerald-500/15 hover:text-emerald-800 dark:text-emerald-400/70 dark:hover:bg-emerald-500/20 dark:hover:text-emerald-200'
                              : 'text-rose-600/70 hover:bg-rose-500/15 hover:text-rose-800 dark:text-rose-400/70 dark:hover:bg-rose-500/20 dark:hover:text-rose-200'
                          }
                        />
                      </div>
                      <div
                        className={`mt-1 text-sm font-extrabold tabular-nums ${
                          isRetainedPos
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {fmtPct(ci.retainedGrowthShare, true)}
                      </div>
                      <div
                        className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400 tabular-nums"
                        title={`Δ ${fmtSigned(ci.retainedDelta, metric, true)} · NRR ${fmtPct(ci.nrr)}`}
                      >
                        Δ {fmtSigned(ci.retainedDelta, metric, true)} · NRR {fmtPct(ci.nrr)}
                      </div>
                    </div>
                  );
                })()}

                {/* New Customer Growth Share */}
                <div className="relative rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-2.5 shadow-sm hover:z-30 focus-within:z-30 dark:border-amber-500/20 dark:bg-amber-950/20">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      New Customer Growth Share
                    </div>
                    <KpiInfoTooltip
                      id="kpi-tip-new-growth-share"
                      title="New Customer Growth Share"
                      meaning={`Share of total YoY growth rate contributed by newly acquired customers in CY (PY = 0, CY ≠ 0). Together with Retained Growth Share, it reconciles to total YoY growth.`}
                      formula="New Customer Share = Σ CY (New Customers) ÷ |Σ PY Base| · Identity: Retained + New = Total YoY Growth %"
                      alignClass="right-0"
                      iconToneClass="text-amber-600/70 hover:bg-amber-500/15 hover:text-amber-800 dark:text-amber-400/70 dark:hover:bg-amber-500/20 dark:hover:text-amber-200"
                    />
                  </div>
                  <div className="mt-1 text-sm font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                    {fmtPct(ci.newGrowthShare, true)}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400 tabular-nums"
                    title={`${ci.segments.new.count.toLocaleString('en-US')} new · CY ${fmtMetric(ci.newDelta, metric, true)}`}
                  >
                    {ci.segments.new.count.toLocaleString('en-US')} new · CY {fmtMetric(ci.newDelta, metric, true)}
                  </div>
                </div>
              </div>

              {/* 2. Segment Table + 3. Defector Watchlist */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Lifecycle Segment Table (7 cols on lg) */}
                <div className="flex flex-col overflow-hidden rounded-xl border border-indigo-100/80 bg-white/60 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-7">
                  <div className="flex items-center justify-between border-b border-indigo-100/80 bg-indigo-50/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/80">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-950 dark:text-indigo-200">
                      <UserCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      Customer Lifecycle Segments (Click row to filter Customer Table)
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Stable band: ±5%
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs tabular-nums">
                      <thead className="bg-indigo-50/40 text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
                        <tr>
                          <th className="border-b border-indigo-100/80 px-3 py-2 dark:border-slate-800">Segment</th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            Customers
                          </th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            PY ({result.period.pyLabel})
                          </th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            CY ({result.period.cyLabel})
                          </th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            YoY Δ
                          </th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            YoY %
                          </th>
                          <th className="border-b border-indigo-100/80 px-3 py-2 text-right dark:border-slate-800">
                            Contrib. %
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-indigo-100/60 dark:divide-slate-800/70">
                        {CUSTOMER_SEGMENTS.map((seg) => {
                          const st = ci.segments[seg];
                          const d = deriveRow(st.sums, metric);
                          const pp = contributionPp(d.delta, effectiveTotalPy);
                          const countShare = totalCustCount > 0 ? st.count / totalCustCount : 0;
                          const isSelected = customerStatusFilter === seg;
                          const isPos = d.delta > 0 && !isZero(d.delta);
                          const isNeg = d.delta < 0 && !isZero(d.delta);
                          return (
                            <tr
                              key={seg}
                              tabIndex={0}
                              onClick={() => handleSegmentClick(seg)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleSegmentClick(seg);
                                }
                              }}
                              aria-current={isSelected ? 'true' : undefined}
                              title={`Click to filter Customer table by ${CUSTOMER_SEGMENT_LABEL[seg]}`}
                              className={`cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-fuchsia-500 ${
                                isSelected
                                  ? 'bg-fuchsia-500/15 font-semibold dark:bg-fuchsia-500/25'
                                  : 'hover:bg-indigo-500/10 dark:hover:bg-indigo-500/15'
                              }`}
                            >
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${SEGMENT_BADGE[seg]}`}
                                >
                                  {seg === 'new' && <Sparkles className="h-3 w-3" />}
                                  {CUSTOMER_SEGMENT_LABEL[seg]}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-slate-700 dark:text-slate-200">
                                {st.count.toLocaleString('en-US')}{' '}
                                <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                  ({fmtPct(countShare)})
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                                {fmtMetric(d.py, metric, false)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-slate-900 dark:text-white">
                                {fmtMetric(d.cy, metric, false)}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-bold ${
                                  isPos
                                    ? 'text-up dark:text-up-light'
                                    : isNeg
                                      ? 'text-down dark:text-down-light'
                                      : 'text-slate-500'
                                }`}
                              >
                                {fmtSigned(d.delta, metric, false)}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-bold ${
                                  isPos
                                    ? 'text-up dark:text-up-light'
                                    : isNeg
                                      ? 'text-down dark:text-down-light'
                                      : 'text-slate-500'
                                }`}
                              >
                                {fmtGrowth(d.growth)}
                              </td>
                              <td
                                className={`px-3 py-2 text-right font-bold ${
                                  isPos
                                    ? 'text-up dark:text-up-light'
                                    : isNeg
                                      ? 'text-down dark:text-down-light'
                                      : 'text-slate-500'
                                }`}
                              >
                                {fmtPp(pp)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Defector Watchlist: Top 10 Lost Customers (5 cols on lg) */}
                <div className="flex flex-col overflow-hidden rounded-xl border border-rose-500/25 bg-white/60 dark:border-rose-500/20 dark:bg-slate-900/40 lg:col-span-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/20 bg-rose-50/60 px-3 py-2 dark:border-slate-800 dark:bg-rose-950/30">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-900 dark:text-rose-200">
                      <UserMinus className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                      Defector Watchlist (Top {defectors.length} Lost)
                    </span>
                    <button
                      type="button"
                      onClick={handleExportWatchlist}
                      disabled={defectors.length === 0}
                      title="Export Defector Watchlist to Excel"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-40 dark:text-emerald-300"
                    >
                      <FileSpreadsheet className="h-3 w-3" />
                      Export watchlist
                    </button>
                  </div>

                  {defectors.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No lost customers in this period.
                    </div>
                  ) : (
                    <div className="max-h-[260px] overflow-auto">
                      <table className="w-full border-collapse text-left text-xs tabular-nums">
                        <thead className="sticky top-0 z-10 bg-rose-50/95 text-[10px] font-extrabold uppercase tracking-wider text-rose-950 backdrop-blur-md dark:bg-slate-900/95 dark:text-rose-200">
                          <tr>
                            <th className="border-b border-rose-200/60 px-2.5 py-1.5 dark:border-slate-800">
                              Customer
                            </th>
                            <th className="border-b border-rose-200/60 px-2 py-1.5 dark:border-slate-800">
                              Brick (CY)
                            </th>
                            <th className="border-b border-rose-200/60 px-2 py-1.5 text-right dark:border-slate-800">
                              PY Lost
                            </th>
                            <th className="border-b border-rose-200/60 px-2.5 py-1.5 text-right dark:border-slate-800">
                              Contrib. %
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rose-100/60 dark:divide-slate-800/70">
                          {defectors.map(({ row: r, pyVal, contribPp }) => {
                            const isOpen = expandedDefectors.has(r.id);
                            const entry = itemsByRow[r.id];
                            const otherPeriodMonths = activeOtherPeriodMonths(r, metric);
                            return (
                              <React.Fragment key={r.id}>
                                <tr
                                  onClick={() => toggleDefector(r)}
                                  className="cursor-pointer hover:bg-rose-500/10 dark:hover:bg-rose-500/15"
                                >
                                  <td className="px-2.5 py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                                    <div className="flex items-center justify-between gap-1">
                                      <div className="flex min-w-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleDefector(r);
                                          }}
                                          aria-expanded={isOpen}
                                          aria-label={`${isOpen ? 'Hide' : 'Show'} items previously bought by ${r.label}`}
                                          className="rounded p-0.5 text-rose-600 hover:bg-rose-500/15 dark:text-rose-400"
                                        >
                                          {isOpen ? (
                                            <ChevronDown className="h-3.5 w-3.5" />
                                          ) : (
                                            <ChevronRight className="h-3.5 w-3.5" />
                                          )}
                                        </button>
                                        <span className="truncate" dir="auto" title={r.label}>
                                          {r.label}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          startTransition(() =>
                                            addDrillRow([{ field: 'CustomerID', value: r.value, label: r.label }])
                                          );
                                        }}
                                        title={`Filter dashboard by ${r.label}`}
                                        aria-label={`Filter dashboard by ${r.label}`}
                                        className="rounded p-0.5 text-rose-500 hover:bg-rose-500/15"
                                      >
                                        <Filter className="h-3 w-3" />
                                      </button>
                                    </div>
                                    {otherPeriodMonths && (
                                      <div className="mt-0.5 pl-5">
                                        <span
                                          title={formatActiveOtherPeriodTooltip(otherPeriodMonths)}
                                          className="inline-flex cursor-help items-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300"
                                        >
                                          {ACTIVE_OTHER_PERIOD_LABEL}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300" dir="auto">
                                    <span className="truncate">{r.brick}</span>
                                  </td>
                                  <td className="px-2 py-1.5 text-right font-semibold text-slate-700 dark:text-slate-200">
                                    {fmtMetric(pyVal, metric, false)}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-bold text-down dark:text-down-light">
                                    {fmtPp(contribPp)}
                                  </td>
                                </tr>
                                {isOpen && (
                                  <>
                                    {entry === undefined || entry === 'loading' ? (
                                      <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                                        <td colSpan={4} className="px-6 py-1.5 text-xs text-slate-500">
                                          <span className="inline-flex items-center gap-1.5">
                                            <Loader2 className="h-3 w-3 animate-spin text-sky-500" />
                                            Loading prior items…
                                          </span>
                                        </td>
                                      </tr>
                                    ) : entry === 'error' ? (
                                      <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                                        <td colSpan={4} className="px-6 py-1.5 text-xs text-rose-600">
                                          Could not load items.
                                        </td>
                                      </tr>
                                    ) : entry.length === 0 ? (
                                      <tr className="bg-slate-50/70 dark:bg-slate-900/40">
                                        <td colSpan={4} className="px-6 py-1.5 text-xs text-slate-500">
                                          No prior items found.
                                        </td>
                                      </tr>
                                    ) : (
                                      [...entry]
                                        .sort(
                                          (a, b) =>
                                            (metric === 'units' ? b.sums.pyQ - a.sums.pyQ : b.sums.pyV - a.sums.pyV)
                                        )
                                        .map((it) => {
                                          const itPy = metric === 'units' ? it.sums.pyQ : it.sums.pyV;
                                          const itPp = contributionPp(-itPy, effectiveTotalPy);
                                          return (
                                            <tr
                                              key={it.id}
                                              className="bg-cyan-50/45 text-[11px] dark:bg-cyan-950/20"
                                            >
                                              <td className="py-1 pl-7 pr-2 text-slate-700 dark:text-slate-200" colSpan={2}>
                                                <div className="flex items-center gap-1.5">
                                                  <Package className="h-3 w-3 shrink-0 text-cyan-500" />
                                                  <span className="truncate" dir="auto">
                                                    {it.label}
                                                  </span>
                                                  {it.brand && (
                                                    <span className="rounded bg-cyan-500/10 px-1 py-0.5 text-[10px] text-cyan-700 dark:text-cyan-300">
                                                      {it.brand}
                                                    </span>
                                                  )}
                                                </div>
                                              </td>
                                              <td className="px-2 py-1 text-right text-slate-600 dark:text-slate-300">
                                                {fmtMetric(itPy, metric, false)}
                                              </td>
                                              <td className="px-2.5 py-1 text-right font-semibold text-down dark:text-down-light">
                                                {fmtPp(itPp)}
                                              </td>
                                            </tr>
                                          );
                                        })
                                    )}
                                  </>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
