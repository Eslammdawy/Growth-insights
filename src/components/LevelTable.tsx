import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { DrillChip, GroupRow, ItemTarget, LEVEL_LABEL, Level, sumRows } from '../lib/aggregate';
import { exportLevelTableToExcel } from '../lib/exportExcel';
import { fmtGrowth, fmtMetric, fmtPct, fmtPp, fmtSigned } from '../lib/format';
import {
  classifyCustomerSegment,
  contributionPp,
  deriveRow,
  emptySums,
  returnsRateForMetric,
} from '../lib/metrics';
import { StatusFilter, useDashboardStore } from '../store/useDashboardStore';
import { CHAINS_SUFFIX, FlatRow, LevelTableRow, SortId, sortList } from './LevelTableRow';

export { LevelTableRow } from './LevelTableRow';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All rows' },
  { value: 'growing', label: 'Growing' },
  { value: 'declining', label: 'Declining' },
  { value: 'new', label: 'New' },
  { value: 'lost', label: 'Lost (−100%)' },
];

const CUSTOMER_STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All segments' },
  { value: 'new', label: 'New' },
  { value: 'growing', label: 'Growing (>+5%)' },
  { value: 'stable', label: 'Stable (±5%)' },
  { value: 'declining', label: 'Declining (<−5%)' },
  { value: 'lost', label: 'Lost (−100%)' },
];

const TOP_N_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All ranks' },
  { value: '10', label: 'Top 10' },
  { value: '25', label: 'Top 25' },
  { value: '50', label: 'Top 50' },
  { value: '-10', label: 'Bottom 10' },
  { value: '-25', label: 'Bottom 25' },
];

const LEVEL_THEME: Record<
  Level,
  {
    topBar: string;
    toolbarBg: string;
    badge: string;
    theadBg: string;
  }
> = {
  subtype: {
    topBar: 'from-indigo-500 via-violet-500 to-purple-500',
    toolbarBg: 'from-indigo-50/80 via-violet-50/40 to-white/90 dark:from-indigo-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-indigo-600 to-violet-600',
    theadBg: 'from-indigo-100/95 via-violet-50/95 to-indigo-50/95 dark:from-slate-900/95 dark:via-indigo-950/90 dark:to-slate-900/95',
  },
  distributor: {
    topBar: 'from-cyan-500 via-sky-500 to-blue-600',
    toolbarBg: 'from-cyan-50/80 via-sky-50/40 to-white/90 dark:from-cyan-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-cyan-600 to-blue-600',
    theadBg: 'from-cyan-100/95 via-sky-50/95 to-cyan-50/95 dark:from-slate-900/95 dark:via-cyan-950/90 dark:to-slate-900/95',
  },
  chain: {
    topBar: 'from-purple-500 via-pink-500 to-rose-500',
    toolbarBg: 'from-purple-50/80 via-pink-50/40 to-white/90 dark:from-purple-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-purple-600 to-pink-600',
    theadBg: 'from-purple-100/95 via-pink-50/95 to-purple-50/95 dark:from-slate-900/95 dark:via-purple-950/90 dark:to-slate-900/95',
  },
  territory: {
    topBar: 'from-emerald-500 via-teal-500 to-cyan-500',
    toolbarBg: 'from-emerald-50/80 via-teal-50/40 to-white/90 dark:from-emerald-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-emerald-600 to-teal-600',
    theadBg: 'from-emerald-100/95 via-teal-50/95 to-emerald-50/95 dark:from-slate-900/95 dark:via-emerald-950/90 dark:to-slate-900/95',
  },
  brick: {
    topBar: 'from-amber-500 via-orange-500 to-rose-500',
    toolbarBg: 'from-amber-50/80 via-orange-50/40 to-white/90 dark:from-amber-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-amber-500 to-orange-600',
    theadBg: 'from-amber-100/95 via-orange-50/95 to-amber-50/95 dark:from-slate-900/95 dark:via-amber-950/90 dark:to-slate-900/95',
  },
  customer: {
    topBar: 'from-fuchsia-500 via-purple-500 to-indigo-500',
    toolbarBg: 'from-fuchsia-50/80 via-purple-50/40 to-white/90 dark:from-fuchsia-950/50 dark:via-slate-900/90 dark:to-slate-900/90',
    badge: 'from-fuchsia-600 to-purple-600',
    theadBg: 'from-fuchsia-100/95 via-purple-50/95 to-indigo-50/95 dark:from-slate-900/95 dark:via-purple-950/90 dark:to-slate-900/95',
  },
};

interface LevelTableProps {
  level: Level;
}

export const LevelTable: React.FC<LevelTableProps> = ({ level }) => {
  const [, startTransition] = useTransition();

  const {
    rows,
    period,
    totals,
    grossTotals,
    metric,
    txTypes,
    showReturns,
    setShowReturns,
    customerStatusFilter,
    setCustomerStatusFilter,
    itemsByRow,
    fetchItems,
    fetchAllLevelsItems,
    addDrillRow,
  } = useDashboardStore(
    useShallow((s) => ({
      rows: s.result?.levels[level],
      period: s.result?.period,
      totals: s.result?.totals,
      grossTotals: s.result?.grossTotals,
      metric: s.metric,
      txTypes: s.txTypes,
      showReturns: s.showReturns,
      setShowReturns: s.setShowReturns,
      customerStatusFilter: s.customerStatusFilter,
      setCustomerStatusFilter: s.setCustomerStatusFilter,
      itemsByRow: s.itemsByRow,
      fetchItems: s.fetchItems,
      fetchAllLevelsItems: s.fetchAllLevelsItems,
      addDrillRow: s.addDrillRow,
    }))
  );

  const [sort, setSort] = useState<{ id: SortId; desc: boolean }>({ id: 'delta', desc: true });
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [localStatus, setLocalStatus] = useState<StatusFilter>('all');
  const status = level === 'customer' ? customerStatusFilter : localStatus;
  const setStatus = level === 'customer' ? setCustomerStatusFilter : setLocalStatus;
  const [topN, setTopN] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [collapsed, setCollapsed] = useState(true);
  const [exporting, setExporting] = useState(false);
  const targets = useRef(new Map<string, ItemTarget>());

  // Auto-expand when user jumps to this level from the jump bar
  useEffect(() => {
    const onExpand = (e: Event) => {
      const ce = e as CustomEvent<Level>;
      if (ce.detail === level) {
        setCollapsed(false);
      }
    };
    window.addEventListener('expand-level', onExpand);
    return () => window.removeEventListener('expand-level', onExpand);
  }, [level]);

  const rowList = rows ?? [];
  const totalPy = totals ? (metric === 'units' ? totals.pyQ : totals.pyV) : 0;
  const bothTxTypes = txTypes.includes('Sales') && txTypes.includes('Return Sales');
  const effectiveShowReturns = showReturns && bothTxTypes;
  const portfolioReturnsRatePct =
    bothTxTypes && totals && grossTotals ? returnsRateForMetric(totals, grossTotals, metric, 'cy') : null;

  // Re-fetch item breakdowns of expanded rows that exist in the current slice after analysis refreshes.
  const activeRowIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rowList) {
      ids.add(r.id);
      if (r.children) {
        for (const ch of r.children) ids.add(ch.id);
      }
    }
    return ids;
  }, [rowList]);

  useEffect(() => {
    for (const key of expanded) {
      if (key.endsWith(CHAINS_SUFFIX)) continue;
      if (!activeRowIds.has(key)) continue;
      const t = targets.current.get(key);
      if (t && itemsByRow[key] === undefined) void fetchItems(key, t);
    }
  }, [expanded, activeRowIds, itemsByRow, fetchItems]);

  const toggle = useCallback((key: string, target?: ItemTarget) => {
    if (target) {
      targets.current.set(key, target);
    }
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleFilter = useCallback(
    (r: GroupRow) => {
      const chips: DrillChip[] = [];
      if (r.field === 'Chain' && r.parentValue !== undefined) {
        chips.push({ field: 'SubType', value: r.parentValue, label: r.parentValue });
        chips.push({ field: 'Chain', value: r.value, label: r.label });
      } else if (r.field !== 'Item') {
        chips.push({ field: r.field, value: r.value, label: r.label });
      }
      if (chips.length) {
        startTransition(() => {
          addDrillRow(chips);
        });
      }
    },
    [addDrillRow]
  );

  const topRows = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    let list = rowList.map((row) => ({ row, d: deriveRow(row.sums, metric) }));
    if (status !== 'all') {
      if (level === 'customer') {
        list = list.filter((x) => classifyCustomerSegment(x.row.sums, metric) === status);
      } else {
        list = list.filter((x) => x.d.status === status);
      }
    }
    if (q) {
      list = list.filter(({ row: r }) =>
        [r.label, r.customerId, r.brick, r.territory, r.subType, ...(r.children?.map((c) => c.label) ?? [])].some(
          (s) => s && s.toLowerCase().includes(q),
        ),
      );
    }
    if (topN) {
      const byDelta = sortList(list, 'delta', true, totalPy, metric);
      list = topN > 0 ? byDelta.slice(0, topN) : byDelta.slice(topN).reverse();
    }
    return sortList(list, sort.id, sort.desc, totalPy, metric);
  }, [rowList, metric, status, level, deferredSearch, topN, sort, totalPy]);

  const maxMag = useMemo(() => {
    let m = 0;
    for (const x of topRows) m = Math.max(m, Math.abs(x.d.delta));
    return m || 1;
  }, [topRows]);

  const flat = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    const pushItems = (key: string, depth: number) => {
      const entry = itemsByRow[key];
      if (entry === undefined || entry === 'loading') {
        out.push({ kind: 'status', key: `${key}#status`, depth, state: 'loading' });
      } else if (entry === 'error') {
        const t = targets.current.get(key);
        out.push({
          kind: 'status',
          key: `${key}#status`,
          depth,
          state: 'error',
          retry: t ? () => void fetchItems(key, t) : undefined,
        });
      } else if (entry.length === 0) {
        out.push({ kind: 'status', key: `${key}#status`, depth, state: 'empty' });
      } else {
        const items = sortList(
          entry.map((row) => ({ row, d: deriveRow(row.sums, metric) })),
          sort.id,
          sort.desc,
          totalPy,
          metric,
        );
        for (const it of items) out.push({ kind: 'item', key: it.row.id, row: it.row, d: it.d, depth });
      }
    };
    for (const top of topRows) {
      const r = top.row;
      const target: ItemTarget = { level, value: r.value };
      out.push({ kind: 'row', key: r.id, row: r, d: top.d, depth: 0, target });
      if (expanded.has(r.id)) pushItems(r.id, 1);
      if (r.children && expanded.has(r.id + CHAINS_SUFFIX)) {
        const chains = sortList(
          r.children.map((row) => ({ row, d: deriveRow(row.sums, metric) })),
          sort.id,
          sort.desc,
          totalPy,
          metric,
        );
        for (const ch of chains) {
          const ct: ItemTarget = { level: 'subtype', value: r.value, chain: ch.row.value };
          out.push({ kind: 'chain', key: ch.row.id, row: ch.row, d: ch.d, depth: 1, target: ct });
          if (expanded.has(ch.row.id)) pushItems(ch.row.id, 2);
        }
      }
    }
    return out;
  }, [topRows, expanded, itemsByRow, metric, sort, level, fetchItems, totalPy]);

  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: collapsed ? 0 : flat.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 42,
    overscan: 12,
  });

  const isTableFiltered = Boolean(deferredSearch.trim()) || status !== 'all' || topN !== null;
  const footerRows = useMemo(
    () => (isTableFiltered ? topRows.map((x) => x.row) : rowList),
    [isTableFiltered, topRows, rowList],
  );
  const tableTotals = useMemo(() => sumRows(footerRows), [footerRows]);
  const tableGrossTotals = useMemo(() => {
    const s = emptySums();
    for (const r of footerRows) {
      if (r.gross) {
        s.pyQ += r.gross.pyQ;
        s.pyV += r.gross.pyV;
        s.cyQ += r.gross.cyQ;
        s.cyV += r.gross.cyV;
      }
    }
    return s;
  }, [footerRows]);

  // Flat export: every visible parent row (status / search / Top-N, current sort order)
  // broken down into all of its Items, regardless of what is expanded on screen.
  const handleExportExcel = useCallback(async () => {
    if (!rows || !period || !totals || exporting) return;
    setExporting(true);
    try {
      const itemsByLevel = await fetchAllLevelsItems([level]);
      if (!itemsByLevel) return;
      exportLevelTableToExcel({
        level,
        label: LEVEL_LABEL[level],
        rows: topRows.map((x) => x.row),
        itemsByRow: itemsByLevel[level] ?? {},
        period,
        metric,
        portfolioTotals: totals,
        showReturns: effectiveShowReturns,
      });
    } catch (err) {
      console.error('Failed to export table to Excel:', err);
    } finally {
      setExporting(false);
    }
  }, [rows, period, totals, exporting, fetchAllLevelsItems, level, topRows, metric, effectiveShowReturns]);

  if (!rows || !period || !totals) return null;

  const extraCols = level === 'customer' ? 2 : level === 'brick' ? 1 : 0;
  const colCount = 6 + extraCols + (effectiveShowReturns ? 1 : 0);
  const total = deriveRow(tableTotals, metric);
  const totalContribPp = contributionPp(total.delta, totalPy);
  const totalReturnsPct = returnsRateForMetric(tableTotals, tableGrossTotals, metric, 'cy');
  const isPartialLevel = level === 'distributor' || level === 'chain';
  const label = LEVEL_LABEL[level];
  const pluralLabel = label.endsWith('s') ? label.toLowerCase() : `${label.toLowerCase()}s`;
  const themeStyle = LEVEL_THEME[level];
  const totalUp = total.status === 'growing' || total.status === 'new';
  const totalDown = total.status === 'declining' || total.status === 'lost';
  const statusOptions = level === 'customer' ? CUSTOMER_STATUS_OPTIONS : STATUS_OPTIONS;


  const headerCell = (id: SortId, text: string, align: 'left' | 'right' = 'right') => {
    const isSorted = sort.id === id;
    const sortState = isSorted ? (sort.desc ? 'descending' : 'ascending') : 'none';
    return (
      <th
        aria-sort={sortState}
        className={`border-b border-indigo-200/80 dark:border-slate-800 px-3 py-2.5 font-extrabold uppercase tracking-wider text-[11px] text-indigo-950 dark:text-indigo-200 select-none ${
          align === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        <button
          type="button"
          onClick={() => setSort((s) => ({ id, desc: s.id === id ? !s.desc : id !== 'label' }))}
          className={`inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-cyan-400 focus:outline-none ${
            align === 'right' ? 'ml-auto' : ''
          }`}
        >
          {text}
          {sort.id === id ? (
            sort.desc ? (
              <ArrowDown className="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" />
            ) : (
              <ArrowUp className="h-3.5 w-3.5 text-indigo-600 dark:text-cyan-400" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 opacity-40" />
          )}
        </button>
      </th>
    );
  };

  const plainHeader = (text: string) => (
    <th className="border-b border-indigo-200/80 dark:border-slate-800 px-3 py-2.5 text-left font-extrabold uppercase tracking-wider text-[11px] text-indigo-950 dark:text-indigo-200">
      {text}
    </th>
  );

  const vItems = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const padTop = vItems.length ? vItems[0].start : 0;
  const padBottom = vItems.length ? totalSize - vItems[vItems.length - 1].end : 0;

  return (
    <section
      id={`table-${level}`}
      aria-label={`${label} level table`}
      className="glass-panel relative flex flex-col overflow-hidden rounded-2xl border border-indigo-200/70 dark:border-slate-800/80 scroll-mt-28"
    >
      <div className={`h-1.5 w-full bg-gradient-to-r ${themeStyle.topBar}`} />
      {/* Table toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/60 bg-gradient-to-r ${themeStyle.toolbarBg} px-3.5 py-2.5 dark:border-slate-800/80`}>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            title={collapsed ? 'Show table' : 'Hide table'}
            className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-slate-800"
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
          <span className={`inline-flex items-center rounded-lg bg-gradient-to-r ${themeStyle.badge} px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-white shadow-sm`}>
            {label} Level
          </span>
          <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
            {topRows.length.toLocaleString('en-US')} of {rowList.length.toLocaleString('en-US')} · click a row to drill down by items
            {level === 'subtype' && ' · use “chains” for the chain breakdown'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!collapsed && (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-indigo-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={level === 'customer' ? 'Search customer, brick…' : `Search ${label.toLowerCase()}…`}
                  aria-label={`Search ${label}`}
                  className="w-48 rounded-xl border border-indigo-200/80 bg-white/85 py-1 pl-8 pr-7 text-xs text-slate-800 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-100"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StatusFilter)}
                aria-label={`${label} growth status filter`}
                className="rounded-xl border border-indigo-200/80 bg-white/85 px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200"
              >
                {statusOptions.map((o) => (
                  <option key={o.value} value={o.value} className="bg-white dark:bg-slate-900">
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                value={topN === null ? '' : String(topN)}
                onChange={(e) => setTopN(e.target.value === '' ? null : Number(e.target.value))}
                aria-label={`${label} top or bottom N`}
                className="rounded-xl border border-indigo-200/80 bg-white/85 px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200"
              >
                {TOP_N_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value} className="bg-white dark:bg-slate-900">
                    {o.label}
                  </option>
                ))}
              </select>
              {bothTxTypes && (
                <button
                  type="button"
                  onClick={() => setShowReturns(!showReturns)}
                  aria-pressed={showReturns}
                  title="Toggle Returns % column (persisted in URL hash)"
                  className={`rounded-xl border px-2.5 py-1 text-xs font-semibold transition-all ${
                    showReturns
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-800 dark:text-rose-200'
                      : 'border-indigo-200/80 bg-white/85 text-slate-700 hover:bg-indigo-50 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200'
                  }`}
                >
                  Show returns
                </button>
              )}
              {expanded.size > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded(new Set())}
                  className="rounded-xl bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/25 dark:text-indigo-300"
                >
                  Collapse all
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            title={`Export ${label} table to Excel`}
            aria-label={`Export ${label} table to Excel`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 to-teal-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:from-emerald-500/25 hover:to-teal-500/25 dark:border-emerald-500/30 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm transition-all disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{exporting ? 'Exporting…' : 'Export to Excel'}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div ref={parentRef} className="max-h-[440px] overflow-auto">
          <table
            aria-rowcount={flat.length}
            className="w-full border-collapse text-left text-xs"
          >
            <thead className={`sticky top-0 z-20 bg-gradient-to-r ${themeStyle.theadBg} shadow-sm backdrop-blur-md`}>
              <tr>
                {headerCell('label', level === 'customer' ? 'Customer' : label, 'left')}
                {level === 'brick' && plainHeader('Territory')}
                {level === 'customer' && (
                  <>
                    {plainHeader('Brick (CY)')}
                    {plainHeader('SubType')}
                  </>
                )}
                {headerCell('py', `PY (${period.pyLabel})`)}
                {headerCell('cy', `CY (${period.cyLabel})`)}
                {headerCell('delta', 'YoY Growth')}
                {headerCell('growth', 'YoY Growth %')}
                {headerCell('contrib', 'Contrib. %')}
                {effectiveShowReturns && headerCell('returns', 'Returns %')}
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-100/70 dark:divide-slate-800/70">
              {flat.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No rows match the current filters.
                  </td>
                </tr>
              )}
              {padTop > 0 && (
                <tr>
                  <td style={{ height: padTop }} colSpan={colCount} />
                </tr>
              )}
              {vItems.map((v) => {
                const fr = flat[v.index];
                if (fr.kind === 'status') {
                  return (
                    <LevelTableRow
                      key={fr.key}
                      fr={fr}
                      rowIndex={v.index + 1}
                      level={level}
                      metric={metric}
                      colCount={colCount}
                      maxMag={maxMag}
                      totalPy={totalPy}
                      showReturns={effectiveShowReturns}
                      portfolioReturnsRatePct={portfolioReturnsRatePct}
                      itemsOpen={false}
                      chainsOpen={false}
                      onToggle={toggle}
                      onFilter={handleFilter}
                    />
                  );
                }

                const isItem = fr.kind === 'item';
                const itemsOpen = !isItem && expanded.has(fr.row.id);
                const chainsOpen =
                  fr.kind === 'row' && Boolean(fr.row.children?.length) && expanded.has(fr.row.id + CHAINS_SUFFIX);

                return (
                  <LevelTableRow
                    key={fr.key}
                    fr={fr}
                    rowIndex={v.index + 1}
                    level={level}
                    metric={metric}
                    colCount={colCount}
                    maxMag={maxMag}
                    totalPy={totalPy}
                    showReturns={effectiveShowReturns}
                    portfolioReturnsRatePct={portfolioReturnsRatePct}
                    itemsOpen={itemsOpen}
                    chainsOpen={chainsOpen}
                    onToggle={toggle}
                    onFilter={handleFilter}
                  />
                );
              })}
              {padBottom > 0 && (
                <tr>
                  <td style={{ height: padBottom }} colSpan={colCount} />
                </tr>
              )}
            </tbody>
            <tfoot className="sticky bottom-0 z-20 border-t-2 border-indigo-400/50 bg-gradient-to-r from-indigo-950 via-violet-950 to-slate-900 font-bold text-white shadow-inner backdrop-blur-md">
              <tr>
                <td className="px-3 py-2.5 text-indigo-100" colSpan={1 + extraCols}>
                  {isTableFiltered
                    ? `Filtered Subtotal (${topRows.length.toLocaleString('en-US')} of ${rowList.length.toLocaleString('en-US')} ${pluralLabel})`
                    : `Total (${rowList.length.toLocaleString('en-US')} ${pluralLabel})`}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-violet-200">{fmtMetric(total.py, metric, false)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-cyan-300">{fmtMetric(total.cy, metric, false)}</td>
                <td
                  className={`px-3 py-2.5 text-right tabular-nums ${
                    totalUp ? 'text-emerald-400' : totalDown ? 'text-rose-400' : 'text-slate-200'
                  }`}
                >
                  {fmtSigned(total.delta, metric, false)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      totalUp
                        ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40'
                        : totalDown
                          ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-400/40'
                          : 'bg-white/10 text-white'
                    }`}
                  >
                    {totalUp ? '▲ ' : totalDown ? '▼ ' : ''}
                    {fmtGrowth(total.growth)}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  <div className="flex flex-col items-end">
                    <span
                      className={`text-xs font-extrabold ${
                        totalUp ? 'text-emerald-300' : totalDown ? 'text-rose-300' : 'text-slate-200'
                      }`}
                    >
                      {fmtPp(totalContribPp)}
                    </span>
                    <span className="text-[10px] font-medium text-indigo-200/80">
                      {isPartialLevel || isTableFiltered ? 'of portfolio YoY %' : '= portfolio YoY %'}
                    </span>
                  </div>
                </td>
                {effectiveShowReturns && (
                  <td className="px-3 py-2.5 text-right tabular-nums text-rose-200">
                    {totalReturnsPct !== null ? fmtPct(totalReturnsPct / 100) : '–'}
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
