import React, { useMemo, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  Maximize2,
  Moon,
  RotateCcw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  brandOptions,
  distributorOptions,
  itemOptions,
  subTypeOptions,
} from '../../lib/aggregate';
import { BricksCatalog } from '../../lib/bricks';
import { BASEMAP_LABEL, BasemapKey } from '../../lib/carto';
import { CheckboxFilterState, resolveCheckboxFilter } from '../../lib/checkboxFilter';
import { fmtCompact, fmtGrowth, fmtMetric, fmtSigned } from '../../lib/format';
import { MapMode, MappedBrickPoint, ReconciledMapData } from '../../lib/mapData';
import { METRICS, METRIC_LABEL, Metric, metricCells } from '../../lib/metrics';
import {
  ALL_MONTHS,
  ALL_QUARTERS,
  PeriodSelection,
  availableMonthsForQuarters,
  availableQuartersForYears,
  monthFilterState,
  monthLabel,
  parseQuarterLabel,
  quarterFilterState,
  quarterLabel,
} from '../../lib/periods';
import { useDashboardStore } from '../../store/useDashboardStore';
import { CheckboxMultiSelect } from '../CheckboxMultiSelect';
import { DrillChips } from '../DrillChips';
import { SearchableMultiSelect } from '../SearchableMultiSelect';

interface MapControlPanelProps {
  catalog: BricksCatalog | null;
  reconciled: ReconciledMapData | null;
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
  showBubbles: boolean;
  showClusters: boolean;
  showHeat: boolean;
  onToggleBubbles: () => void;
  onToggleClusters: () => void;
  onToggleHeat: () => void;
  basemap: BasemapKey;
  onBasemapChange: (bm: BasemapKey) => void;
  selectedRegions: string[];
  selectedGovs: string[];
  onRegionsChange: (next: string[]) => void;
  onGovsChange: (next: string[]) => void;
  onFitToData: () => void;
  onResetAll: () => void;
  onExportCsv: () => void;
  onSelectBrick: (point: MappedBrickPoint) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  reportHref: string;
}

export const MapControlPanel: React.FC<MapControlPanelProps> = ({
  catalog,
  reconciled,
  mode,
  onModeChange,
  showBubbles,
  showClusters,
  showHeat,
  onToggleBubbles,
  onToggleClusters,
  onToggleHeat,
  basemap,
  onBasemapChange,
  selectedRegions,
  selectedGovs,
  onRegionsChange,
  onGovsChange,
  onFitToData,
  onResetAll,
  onExportCsv,
  onSelectBrick,
  panelOpen,
  onTogglePanel,
  reportHref,
}) => {
  const [, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  const {
    meta,
    result,
    metric,
    setMetric,
    period,
    setPeriod,
    setQuarterFilter,
    setMonthFilter,
    lines,
    setLines,
    brands,
    setBrands,
    items,
    setItems,
    subTypes,
    setSubTypes,
    distributors,
    excludedDistributors,
    setDistributorFilter,
    theme,
    toggleTheme,
    analyzing,
  } = useDashboardStore(
    useShallow((s) => ({
      meta: s.meta,
      result: s.result,
      metric: s.metric,
      setMetric: s.setMetric,
      period: s.period,
      setPeriod: s.setPeriod,
      setQuarterFilter: s.setQuarterFilter,
      setMonthFilter: s.setMonthFilter,
      lines: s.lines,
      setLines: s.setLines,
      brands: s.brands,
      setBrands: s.setBrands,
      items: s.items,
      setItems: s.setItems,
      subTypes: s.subTypes,
      setSubTypes: s.setSubTypes,
      distributors: s.distributors,
      excludedDistributors: s.excludedDistributors,
      setDistributorFilter: s.setDistributorFilter,
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      analyzing: s.analyzing,
    })),
  );

  const updatePeriod = (patch: Partial<PeriodSelection>) => {
    startTransition(() => setPeriod(patch));
  };

  const years = meta?.availability.years ?? [2025, 2026];
  const availQuarters = useMemo(
    () => (meta ? availableQuartersForYears(meta.availability, period.cyYear, period.pyYear) : ALL_QUARTERS),
    [meta, period.cyYear, period.pyYear],
  );
  const quarterOptions = useMemo(() => availQuarters.map(quarterLabel), [availQuarters]);
  const qFilter = useMemo(() => quarterFilterState(period), [period]);
  const qResolved = useMemo(
    () => resolveCheckboxFilter(qFilter, quarterOptions),
    [qFilter, quarterOptions],
  );
  const checkedQuarters = useMemo(
    () =>
      qResolved.checked
        .map((l) => parseQuarterLabel(l))
        .filter((q): q is number => q !== null),
    [qResolved.checked],
  );

  const availMonths = useMemo(
    () =>
      meta
        ? availableMonthsForQuarters(meta.availability, period.cyYear, period.pyYear, checkedQuarters)
        : ALL_MONTHS,
    [meta, period.cyYear, period.pyYear, checkedQuarters],
  );
  const monthOptions = useMemo(() => availMonths.map(monthLabel), [availMonths]);
  const mFilter = useMemo(() => monthFilterState(period), [period]);

  const availableLines = useMemo(() => meta?.lines ?? [], [meta]);
  const availableBrands = useMemo(
    () => (meta ? brandOptions(meta, lines) : []),
    [meta, lines],
  );
  const availableItems = useMemo(
    () => (meta ? itemOptions(meta, lines, brands) : []),
    [meta, lines, brands],
  );
  const availableSubTypes = useMemo(() => (meta ? subTypeOptions(meta, []) : []), [meta]);
  const availableDistributors = useMemo(
    () => (meta ? distributorOptions(meta, { lines, brands, items }) : []),
    [meta, lines, brands, items],
  );
  const distributorFilter: CheckboxFilterState = useMemo(
    () =>
      distributors.length > 0
        ? { mode: 'include', values: distributors }
        : { mode: 'exclude', values: excludedDistributors },
    [distributors, excludedDistributors],
  );

  const regionOptions = useMemo(() => catalog?.regions ?? [], [catalog]);
  const govOptions = useMemo(() => {
    if (!catalog) return [];
    if (selectedRegions.length === 0) return catalog.governorates;
    const set = new Set<string>();
    for (const r of selectedRegions) {
      for (const g of catalog.regionGovs[r] ?? []) set.add(g);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
  }, [catalog, selectedRegions]);

  const activeCells = useMemo(() => {
    if (!reconciled) return null;
    return metricCells(reconciled.mappedSums, metric);
  }, [reconciled, metric]);

  const unmappedCells = useMemo(() => {
    if (!reconciled || reconciled.unmapped.length === 0) return null;
    return metricCells(reconciled.unmappedSums, metric);
  }, [reconciled, metric]);

  const mappedPoints = reconciled?.mapped ?? [];

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return mappedPoints
      .filter((p) =>
        `${p.geo.name} ${p.geo.territory} ${p.geo.gov} ${p.geo.region}`.toLowerCase().includes(q),
      )
      .sort((a, b) =>
        mode === 'yoy' ? Math.abs(b.delta) - Math.abs(a.delta) : Math.abs(b.cy) - Math.abs(a.cy),
      )
      .slice(0, 10);
  }, [mappedPoints, searchQuery, mode]);

  const topBricks = useMemo(() => {
    return [...mappedPoints]
      .sort((a, b) => (mode === 'yoy' ? b.delta - a.delta : b.cy - a.cy))
      .slice(0, 10);
  }, [mappedPoints, mode]);

  const maxLb = useMemo(() => {
    let m = 0;
    for (const p of topBricks) {
      const v = Math.abs(mode === 'yoy' ? p.delta : p.cy);
      if (v > m) m = v;
    }
    return m || 1;
  }, [topBricks, mode]);

  const unmappedNames =
    reconciled?.unmapped.map((r) => r.label).slice(0, 3).join(', ') ?? '';

  return (
    <aside
      aria-label="Map Controls"
      className={`glass-panel fixed inset-x-0 bottom-0 z-30 flex flex-col border border-slate-200/90 bg-white/95 text-slate-900 shadow-2xl transition-all dark:border-slate-700/80 dark:bg-slate-900/95 dark:text-slate-100 sm:inset-x-auto sm:bottom-auto sm:right-3.5 sm:top-3.5 sm:rounded-2xl ${
        panelOpen
          ? 'max-h-[72vh] rounded-t-2xl sm:max-h-[calc(100vh-28px)] sm:w-[344px]'
          : 'rounded-t-2xl sm:w-auto sm:rounded-2xl'
      }`}
    >
      {/* Mobile drag/peek indicator */}
      <button
        type="button"
        onClick={onTogglePanel}
        className="flex w-full items-center justify-center pt-1.5 pb-0.5 sm:hidden"
        aria-label={panelOpen ? 'Collapse map panel' : 'Expand map panel'}
      >
        <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
      </button>

      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 ${
          panelOpen ? 'border-b border-slate-200/80 dark:border-slate-800' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <img
            src={`${import.meta.env.BASE_URL}hpg-logo.jpg`}
            alt="HPG"
            className="h-7 w-auto shrink-0 rounded bg-white object-contain p-0.5 ring-1 ring-indigo-200/60 dark:ring-slate-700"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-extrabold tracking-tight text-[#6B3A1E] dark:text-[#D6A77A]">
                Sales Map
              </span>
              {analyzing && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" title="Updating…" />
              )}
            </div>
            {/* Desktop subtitle / Mobile collapsed KPI peek */}
            {result && (
              <div className="truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                <span className={panelOpen ? 'inline' : 'hidden sm:inline'}>
                  {result.period.banner}
                </span>
                {!panelOpen && activeCells && (
                  <span className="inline font-semibold tabular-nums sm:hidden">
                    {mappedPoints.length} bricks · {fmtCompact(activeCells.cy)} ·{' '}
                    <span
                      className={
                        activeCells.delta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : activeCells.delta < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : ''
                      }
                    >
                      {fmtGrowth(activeCells.growth)}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <a
            href={reportHref}
            title="Open Growth Report"
            className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:inline-flex"
          >
            <span>Report</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onTogglePanel}
            aria-expanded={panelOpen}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {panelOpen ? (
              <>
                <span className="hidden sm:inline">Hide</span>
                <ChevronDown className="h-3.5 w-3.5 sm:hidden" />
              </>
            ) : (
              <>
                <span>Controls</span>
                <ChevronUp className="h-3.5 w-3.5 sm:hidden" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      {panelOpen && (
        <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-3 pb-24 pt-2.5 sm:pb-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-4 gap-1.5">
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Bricks
              </div>
              <div className="mt-0.5 text-xs font-extrabold tabular-nums">
                {mappedPoints.length.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                CY
              </div>
              <div
                className={`mt-0.5 truncate text-xs font-extrabold tabular-nums ${
                  activeCells && activeCells.cy < 0 ? 'text-rose-600 dark:text-rose-400' : ''
                }`}
                title={activeCells ? fmtMetric(activeCells.cy, metric) : undefined}
              >
                {activeCells ? fmtCompact(activeCells.cy) : '–'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                YoY Δ
              </div>
              <div
                className={`mt-0.5 truncate text-xs font-extrabold tabular-nums ${
                  activeCells && activeCells.delta > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : activeCells && activeCells.delta < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : ''
                }`}
                title={activeCells ? fmtSigned(activeCells.delta, metric) : undefined}
              >
                {activeCells
                  ? `${activeCells.delta > 0 ? '+' : activeCells.delta < 0 ? '−' : ''}${fmtCompact(Math.abs(activeCells.delta))}`
                  : '–'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                YoY %
              </div>
              <div
                className={`mt-0.5 text-xs font-extrabold tabular-nums ${
                  activeCells && (activeCells.status === 'growing' || activeCells.status === 'new')
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : activeCells && (activeCells.status === 'declining' || activeCells.status === 'lost')
                      ? 'text-rose-600 dark:text-rose-400'
                      : ''
                }`}
              >
                {activeCells ? fmtGrowth(activeCells.growth) : '–'}
              </div>
            </div>
          </div>

          {/* Unmapped / Geo reconciliation notice */}
          {reconciled && unmappedCells && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50/90 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0 leading-snug">
                <strong>{reconciled.unmapped.length} unmapped brick{reconciled.unmapped.length > 1 ? 's' : ''}</strong>{' '}
                ({unmappedNames}{reconciled.unmapped.length > 3 ? '…' : ''}):{' '}
                <span className="font-semibold tabular-nums">
                  {fmtMetric(unmappedCells.cy, metric, metric === 'value')}
                </span>{' '}
                CY. Mapped + unmapped = Report total.
              </div>
            </div>
          )}

          {reconciled?.geoFilterActive && (
            <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-2.5 py-1 text-[10.5px] font-medium text-indigo-800 dark:border-indigo-700/50 dark:bg-indigo-950/50 dark:text-indigo-200">
              Geo filter active: showing {mappedPoints.length} of {reconciled.allMapped.length} mapped bricks.
            </div>
          )}

          {/* Brick Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchMatches.length > 0) {
                  e.preventDefault();
                  const hit = searchMatches[0];
                  setSearchQuery(hit.geo.name);
                  setSearchFocused(false);
                  onSelectBrick(hit);
                } else if (e.key === 'Escape') {
                  setSearchFocused(false);
                }
              }}
              placeholder="Search brick, territory, governorate…"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear brick search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {searchFocused && searchQuery.trim() && (
              <div className="absolute inset-x-0 top-[calc(100%+4px)] z-50 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                {searchMatches.length === 0 ? (
                  <div className="px-3 py-2.5 text-center text-[11px] text-slate-500">
                    No matching bricks in current filter.
                  </div>
                ) : (
                  searchMatches.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSearchQuery(p.geo.name);
                        setSearchFocused(false);
                        onSelectBrick(p);
                      }}
                      className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-2.5 py-1.5 text-left last:border-b-0 hover:bg-indigo-50 dark:border-slate-800 dark:hover:bg-indigo-950/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[11.5px] font-semibold">{p.geo.name}</div>
                        <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {[p.geo.territory, p.geo.gov].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-bold tabular-nums ${
                          mode === 'yoy'
                            ? p.delta > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : p.delta < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500'
                            : 'text-indigo-700 dark:text-cyan-300'
                        }`}
                      >
                        {mode === 'yoy' ? fmtGrowth(p.growth) : fmtCompact(p.cy)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Mode + Metric */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Mode
              </div>
              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {(['yoy', 'cy'] as MapMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onModeChange(m)}
                    className={`rounded-md py-1 text-[11px] font-bold transition-all ${
                      mode === m
                        ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-cyan-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {m === 'yoy' ? 'YoY' : 'CY'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Metric
              </div>
              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                {METRICS.map((m: Metric) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`rounded-md py-1 text-[11px] font-bold transition-all ${
                      metric === m
                        ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-cyan-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {METRIC_LABEL[m]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Layers (no 2D/3D toggle in v1) */}
          <div>
            <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Layers
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onToggleBubbles}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-1 text-[11px] font-semibold transition-all ${
                  showBubbles
                    ? 'border-indigo-400 bg-indigo-50 text-indigo-800 dark:border-indigo-500/70 dark:bg-indigo-950/60 dark:text-cyan-200'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${showBubbles ? 'bg-indigo-600' : 'bg-slate-300'}`} />
                Bubbles
              </button>
              <button
                type="button"
                onClick={onToggleClusters}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-1 text-[11px] font-semibold transition-all ${
                  showClusters
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/70 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${showClusters ? 'bg-emerald-600' : 'bg-slate-300'}`} />
                Clusters
              </button>
              <button
                type="button"
                onClick={onToggleHeat}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-1 text-[11px] font-semibold transition-all ${
                  showHeat
                    ? 'border-orange-400 bg-orange-50 text-orange-800 dark:border-orange-500/70 dark:bg-orange-950/60 dark:text-orange-200'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${showHeat ? 'bg-orange-500' : 'bg-slate-300'}`} />
                Heatmap
              </button>
            </div>
          </div>

          {/* Period */}
          <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Period
              </span>
              <div className="flex items-center gap-1">
                <select
                  value={period.cyYear}
                  onChange={(e) => {
                    const cy = Number(e.target.value);
                    updatePeriod({ cyYear: cy, pyYear: cy - 1 });
                  }}
                  aria-label="Current Year"
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      CY {y}
                    </option>
                  ))}
                </select>
                <span className="text-slate-400">vs</span>
                <select
                  value={period.pyYear}
                  onChange={(e) => updatePeriod({ pyYear: Number(e.target.value) })}
                  aria-label="Prior Year"
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  {[...new Set([period.cyYear - 1, ...years])].sort((a, b) => a - b).map((y) => (
                    <option key={y} value={y}>
                      PY {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <CheckboxMultiSelect
                label="Quarters"
                scopeBadge={`${period.cyYear} / ${period.pyYear}`}
                options={quarterOptions}
                value={qFilter}
                onChange={(next) => startTransition(() => setQuarterFilter(next))}
                placeholder="All Qs"
                accent="indigo"
              />
              <CheckboxMultiSelect
                label="Months"
                scopeBadge={qResolved.isActive ? qResolved.checked.join(', ') : 'All Qs'}
                options={monthOptions}
                value={mFilter}
                onChange={(next) => startTransition(() => setMonthFilter(next))}
                placeholder="All months"
                accent="cyan"
                align="right"
              />
            </div>
          </div>

          {/* Geo Filters (Region -> Governorate) */}
          <div className="space-y-1.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Geography
            </div>
            <div className="flex flex-wrap gap-1.5">
              <SearchableMultiSelect
                label="Region"
                scopeBadge="Bricks"
                options={regionOptions}
                selected={selectedRegions}
                onChange={onRegionsChange}
                placeholder="All Regions"
                accent="indigo"
              />
              <SearchableMultiSelect
                label="Gov"
                scopeBadge={selectedRegions.length > 0 ? `${selectedRegions.length} Reg` : 'All'}
                options={govOptions}
                selected={selectedGovs}
                onChange={onGovsChange}
                placeholder="All Govs"
                accent="cyan"
              />
            </div>
          </div>

          {/* Product & Channel Filters (Multi-select parity with Growth Report) */}
          <div className="space-y-1.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Filters
            </div>
            <div className="flex flex-wrap gap-1.5">
              <SearchableMultiSelect
                label="Line"
                scopeBadge="Latest"
                options={availableLines}
                selected={lines}
                onChange={(next) => startTransition(() => setLines(next))}
                placeholder="All Lines"
                accent="purple"
              />
              <SearchableMultiSelect
                label="Brand"
                scopeBadge={lines.length > 0 ? `${lines.length} Line` : 'All'}
                options={availableBrands}
                selected={brands}
                onChange={(next) => startTransition(() => setBrands(next))}
                placeholder="All Brands"
                accent="indigo"
              />
              <SearchableMultiSelect
                label="Product"
                scopeBadge={brands.length > 0 ? `${brands.length} Brand` : 'All'}
                options={availableItems}
                selected={items}
                onChange={(next) => startTransition(() => setItems(next))}
                placeholder="All Products"
                accent="cyan"
              />
              <SearchableMultiSelect
                label="SubType"
                scopeBadge="Channel"
                options={availableSubTypes}
                selected={subTypes}
                onChange={(next) => startTransition(() => setSubTypes(next))}
                placeholder="All SubTypes"
                accent="fuchsia"
              />
              <CheckboxMultiSelect
                label="Distributor"
                scopeBadge="All"
                options={availableDistributors}
                value={distributorFilter}
                onChange={(next) => startTransition(() => setDistributorFilter(next))}
                placeholder="All Distributors"
                accent="emerald"
              />
            </div>
          </div>

          {/* Active Cross-Filter DrillChips */}
          <DrillChips />

          {/* Top-10 Bricks Leaderboard */}
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40">
            <button
              type="button"
              onClick={() => setLeaderboardOpen((o) => !o)}
              className="flex w-full items-center justify-between px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <span>
                Top {Math.min(10, topBricks.length)} Bricks (
                {mode === 'yoy' ? 'YoY Δ' : 'CY'})
              </span>
              {leaderboardOpen ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
            {leaderboardOpen && (
              <div className="max-h-52 space-y-1.5 overflow-y-auto border-t border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                {topBricks.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-slate-500">
                    No bricks match current filter.
                  </div>
                ) : (
                  topBricks.map((p, idx) => {
                    const val = mode === 'yoy' ? p.delta : p.cy;
                    const neg = val < 0;
                    const pct = Math.min(100, (Math.abs(val) / maxLb) * 100);
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => onSelectBrick(p)}
                        className="block w-full rounded-md px-1.5 py-1 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                      >
                        <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded bg-slate-100 text-[9px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {idx + 1}
                            </span>
                            <span className="truncate font-semibold">{p.geo.name}</span>
                          </span>
                          <span
                            className={`shrink-0 font-bold tabular-nums ${
                              mode === 'yoy'
                                ? neg
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                                : neg
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : ''
                            }`}
                          >
                            {mode === 'yoy'
                              ? `${val > 0 ? '+' : val < 0 ? '−' : ''}${fmtCompact(Math.abs(val))}`
                              : fmtCompact(val)}
                          </span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              neg
                                ? 'bg-rose-500'
                                : mode === 'yoy'
                                  ? 'bg-emerald-500'
                                  : 'bg-blue-600'
                            }`}
                            style={{ width: `${pct.toFixed(1)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Basemap Switcher */}
          <div>
            <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Basemap
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['light', 'street', 'dark'] as BasemapKey[]).map((bm) => (
                <button
                  key={bm}
                  type="button"
                  onClick={() => onBasemapChange(bm)}
                  className={`rounded-lg border py-1 text-[11px] font-semibold transition-all ${
                    basemap === bm
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-cyan-400 dark:bg-cyan-500 dark:text-slate-950'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {BASEMAP_LABEL[bm]}
                </button>
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <button
              type="button"
              onClick={onFitToData}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              disabled={mappedPoints.length === 0}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-700/60 dark:bg-indigo-950/60 dark:text-cyan-200"
            >
              <Download className="h-3 w-3" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
