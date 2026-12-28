import React, { useMemo, useTransition } from 'react';
import {
  Calendar,
  MapPin,
  Moon,
  Sun,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { resolveCheckboxFilter } from '../lib/checkboxFilter';
import { METRICS, METRIC_LABEL } from '../lib/metrics';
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
} from '../lib/periods';
import { useDashboardStore } from '../store/useDashboardStore';
import { CheckboxMultiSelect } from './CheckboxMultiSelect';

export const TopBar: React.FC = () => {
  const [, startTransition] = useTransition();
  const {
    meta,
    result,
    metric,
    setMetric,
    period,
    setPeriod,
    setQuarterFilter,
    setMonthFilter,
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
      theme: s.theme,
      toggleTheme: s.toggleTheme,
      analyzing: s.analyzing,
    }))
  );

  const updatePeriod = (patch: Partial<PeriodSelection>) => {
    startTransition(() => {
      setPeriod(patch);
    });
  };

  const years = meta?.availability.years ?? [2025, 2026];

  const availQuarters = useMemo(
    () => (meta ? availableQuartersForYears(meta.availability, period.cyYear, period.pyYear) : ALL_QUARTERS),
    [meta, period.cyYear, period.pyYear]
  );
  const quarterOptions = useMemo(() => availQuarters.map(quarterLabel), [availQuarters]);
  const qFilter = useMemo(() => quarterFilterState(period), [period]);
  const qResolved = useMemo(
    () => resolveCheckboxFilter(qFilter, quarterOptions),
    [qFilter, quarterOptions]
  );
  const checkedQuarters = useMemo(
    () =>
      qResolved.checked
        .map((l) => parseQuarterLabel(l))
        .filter((q): q is number => q !== null),
    [qResolved.checked]
  );

  const availMonths = useMemo(
    () =>
      meta
        ? availableMonthsForQuarters(meta.availability, period.cyYear, period.pyYear, checkedQuarters)
        : ALL_MONTHS,
    [meta, period.cyYear, period.pyYear, checkedQuarters]
  );
  const monthOptions = useMemo(() => availMonths.map(monthLabel), [availMonths]);
  const mFilter = useMemo(() => monthFilterState(period), [period]);

  return (
    <header className="glass-panel sticky top-0 z-40 border-b border-indigo-200/70 bg-gradient-to-r from-white/95 via-indigo-50/40 to-cyan-50/40 px-4 py-1.5 dark:border-indigo-500/25 dark:from-slate-900/95 dark:via-indigo-950/50 dark:to-slate-900/95">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-600 via-violet-500 to-cyan-500" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand & Period Banner */}
        <div className="flex flex-wrap items-center gap-2.5">
          <img
            src={`${import.meta.env.BASE_URL}hpg-logo.jpg`}
            alt="HPG - Hefny Pharma Group"
            className="-my-1 h-10 w-auto shrink-0 rounded-md bg-white object-contain p-0.5 shadow-sm ring-1 ring-indigo-200/60 dark:ring-slate-700/80 sm:h-11"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-[#6B3A1E] dark:text-[#D6A77A]">
                Sales Growth Overview
              </span>
            </div>
            {/* Live Period Banner */}
            {result && (
              <div
                aria-live="polite"
                className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-[#7C4A28] dark:text-[#C69568]"
              >
                {result.period.complete ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                )}
                <span>{result.period.banner}</span>
              </div>
            )}
          </div>
        </div>

        {/* Center: Metric Segmented Toggle + Period Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Segmented Control (Units vs Value only) */}
          <div
            role="group"
            aria-label="Primary metric"
            className="inline-flex rounded-xl border border-indigo-200/70 bg-indigo-50/80 p-1 dark:border-slate-700/80 dark:bg-slate-800/90"
          >
            {METRICS.map((m) => {
              const active = metric === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  aria-pressed={active}
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    active
                      ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-indigo-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {METRIC_LABEL[m]}
                </button>
              );
            })}
          </div>

          {/* Period Selector */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-white/80 px-2 py-0.5 text-xs shadow-sm dark:border-slate-700/80 dark:bg-slate-900/70">
            <Calendar className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            <label className="sr-only" htmlFor="cy-year-select">
              Current Year
            </label>
            <select
              id="cy-year-select"
              value={period.cyYear}
              onChange={(e) => {
                const cy = Number(e.target.value);
                updatePeriod({ cyYear: cy, pyYear: cy - 1 });
              }}
              className="bg-transparent font-bold text-indigo-950 dark:text-cyan-200 focus:outline-none"
              title="Current Year (CY)"
            >
              {years.map((y) => (
                <option key={y} value={y} className="bg-white dark:bg-slate-900">
                  CY {y}
                </option>
              ))}
            </select>
            <span className="font-semibold text-indigo-400">vs</span>
            <label className="sr-only" htmlFor="py-year-select">
              Prior Year
            </label>
            <select
              id="py-year-select"
              value={period.pyYear}
              onChange={(e) => updatePeriod({ pyYear: Number(e.target.value) })}
              className="bg-transparent font-bold text-violet-800 dark:text-violet-300 focus:outline-none"
              title="Prior Year (PY)"
            >
              {[...new Set([period.cyYear - 1, ...years])].sort((a, b) => a - b).map((y) => (
                <option key={y} value={y} className="bg-white dark:bg-slate-900">
                  PY {y}
                </option>
              ))}
            </select>

            <span className="mx-1 text-indigo-200 dark:text-slate-700">|</span>

            <CheckboxMultiSelect
              label="Quarters"
              scopeBadge={`${period.cyYear} / ${period.pyYear}`}
              options={quarterOptions}
              value={qFilter}
              onChange={(next) => startTransition(() => setQuarterFilter(next))}
              placeholder="All Qs"
              accent="indigo"
              ariaLabel="Filter by Quarters"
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
              ariaLabel="Filter by Months"
            />
          </div>
        </div>

        {/* Right: See in Maps + Theme Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const url = new URL('./', document.baseURI);
              url.searchParams.set('view', 'map');
              const currentHash = window.location.hash.replace(/^#/, '');
              const params = new URLSearchParams(currentHash);
              params.set('theme', theme);
              url.hash = params.toString();
              window.open(url.href, '_blank', 'noopener,noreferrer');
            }}
            title="Open current sales data in interactive vector map (new tab)"
            className="map-stoplight-btn inline-flex items-center gap-1.5 rounded-xl border bg-gradient-to-r from-purple-50/95 via-white to-violet-50 px-3 py-1.5 text-xs font-bold text-indigo-900 transition-colors hover:from-purple-100/90 hover:to-violet-100 focus:outline-none focus:ring-2 focus:ring-purple-400 dark:from-purple-950/60 dark:via-violet-950/75 dark:to-indigo-950/50 dark:text-purple-100 dark:hover:from-purple-900/70 dark:hover:to-violet-900/75"
          >
            <span className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center">
              <span
                aria-hidden="true"
                className="map-stoplight-aura pointer-events-none absolute inset-0 rounded-full bg-purple-400/75 blur-[4px] dark:bg-purple-300/80"
              />
              <MapPin
                aria-hidden="true"
                className="map-stoplight-pin relative h-3.5 w-3.5 text-purple-500 dark:text-purple-300"
              />
            </span>
            <span>See in Maps</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-xl border border-indigo-200/80 bg-white/80 p-2 text-indigo-700 shadow-sm hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-amber-300 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Analyzing Progress Bar */}
      {analyzing && (
        <div
          role="progressbar"
          aria-label="Analyzing data"
          className="absolute bottom-0 left-0 right-0 h-0.5 overflow-hidden bg-indigo-200/50 dark:bg-indigo-950/50"
        >
          <div className="h-full w-full bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 animate-indeterminate" />
        </div>
      )}
    </header>
  );
};
