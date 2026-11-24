import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Minus,
  Sparkles,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { fmtCompact, fmtGrowth, fmtMetric, fmtPct, fmtPp, fmtSigned, metricUnitLabel } from '../lib/format';
import { DRIVER_LEVEL_LABEL, rankDrivers } from '../lib/insights';
import {
  computeLatestMonthPace,
  computeMonthlyAvgDelta,
  computePortfolioShare,
  computeReturnsSummary,
} from '../lib/kpi';
import { Metric, growth, metricCells } from '../lib/metrics';
import { useDashboardStore } from '../store/useDashboardStore';
import { KpiInfoTooltip } from './KpiInfoTooltip';

function fmtCompactWithUnit(x: number | null | undefined, metric: Metric): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const clean = Math.abs(x) < 1e-9 ? 0 : x;
  const mag = fmtCompact(clean);
  return metric === 'value' ? `EGP ${mag}` : mag;
}

function fmtSignedCompact(x: number, metric: Metric, includeCurrency = false): string {
  const clean = Math.abs(x) < 1e-9 ? 0 : x;
  const sign = clean > 0 ? '+' : clean < 0 ? '−' : '';
  const mag = fmtCompact(Math.abs(clean));
  return includeCurrency && metric === 'value' ? `${sign}EGP ${mag}` : `${sign}${mag}`;
}

function scrollAndExpand(eventName: string, targetId: string) {
  window.dispatchEvent(new CustomEvent(eventName));
  requestAnimationFrame(() => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

function MonthlySparkline({
  months,
  metric,
}: {
  months: { label: string; sums: { pyQ: number; pyV: number; cyQ: number; cyV: number } }[];
  metric: Metric;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (!months || months.length === 0) return null;

  const points = months.map((m) => {
    const py = metric === 'units' ? m.sums.pyQ : m.sums.pyV;
    const cy = metric === 'units' ? m.sums.cyQ : m.sums.cyV;
    return { label: m.label, py, cy, g: growth(py, cy) };
  });

  const allVals = points.flatMap((p) => [p.py, p.cy]);
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(1, ...allVals);
  const range = maxVal - minVal || 1;

  const width = 110;
  const height = 24;
  const paddingX = 6;
  const paddingY = 4;
  const usableW = width - paddingX * 2;
  const usableH = height - paddingY * 2;

  const getX = (idx: number) =>
    points.length === 1 ? width / 2 : paddingX + (idx / (points.length - 1)) * usableW;
  const getY = (val: number) =>
    height - paddingY - ((val - minVal) / range) * usableH;

  const pyCoords = points.map((p, i) => `${getX(i).toFixed(1)},${getY(p.py).toFixed(1)}`).join(' ');
  const cyCoords = points.map((p, i) => `${getX(i).toFixed(1)},${getY(p.cy).toFixed(1)}`).join(' ');
  const activePt = activeIdx !== null && activeIdx < points.length ? points[activeIdx] : null;
  const activeX = activeIdx !== null && activeIdx < points.length ? getX(activeIdx) : null;

  return (
    <div
      className="relative mt-1 flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400"
      onMouseLeave={() => setActiveIdx(null)}
    >
      {activePt && (
        <div
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-indigo-200/90 bg-white/95 px-2 py-1 text-[10px] font-semibold text-slate-700 shadow-lg ring-1 ring-indigo-500/15 backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 tabular-nums"
        >
          <span className="font-extrabold text-slate-900 dark:text-white">{activePt.label}:</span>{' '}
          <span className="text-cyan-700 dark:text-cyan-300">
            CY {fmtMetric(activePt.cy, metric)}
          </span>{' '}
          ·{' '}
          <span className="text-violet-700 dark:text-violet-300">
            PY {fmtMetric(activePt.py, metric)}
          </span>{' '}
          <span className="font-bold">({fmtGrowth(activePt.g)})</span>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 font-semibold">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-violet-500" />
          PY
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-cyan-500" />
          CY
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-5 w-20 shrink-0 overflow-visible xl:w-24"
        aria-label="Monthly CY versus PY sparkline"
      >
        <polyline
          fill="none"
          stroke="#8b5cf6"
          strokeWidth="1.5"
          strokeDasharray="2.5 2"
          points={pyCoords}
        />
        <polyline
          fill="none"
          stroke="#06b6d4"
          strokeWidth="2"
          points={cyCoords}
        />
        {activeX !== null && activePt && (
          <>
            <line
              x1={activeX}
              y1={1}
              x2={activeX}
              y2={height - 1}
              stroke="currentColor"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <circle
              cx={activeX}
              cy={getY(activePt.py)}
              r="3"
              fill="#8b5cf6"
              stroke="#ffffff"
              strokeWidth="1"
            />
            <circle
              cx={activeX}
              cy={getY(activePt.cy)}
              r="3"
              fill="#06b6d4"
              stroke="#ffffff"
              strokeWidth="1"
            />
          </>
        )}
        {activeIdx === null && points.length > 0 && (
          <>
            <circle
              cx={getX(points.length - 1)}
              cy={getY(points[points.length - 1].py)}
              r="2.25"
              fill="#8b5cf6"
            />
            <circle
              cx={getX(points.length - 1)}
              cy={getY(points[points.length - 1].cy)}
              r="2.25"
              fill="#06b6d4"
            />
          </>
        )}
        {points.map((p, i) => {
          const leftX = i === 0 ? 0 : (getX(i - 1) + getX(i)) / 2;
          const rightX = i === points.length - 1 ? width : (getX(i) + getX(i + 1)) / 2;
          return (
            <rect
              key={p.label}
              x={leftX}
              y={0}
              width={Math.max(4, rightX - leftX)}
              height={height}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${p.label}: CY ${fmtMetric(p.cy, metric)}, PY ${fmtMetric(p.py, metric)}, YoY ${fmtGrowth(p.g)}`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActiveIdx(i)}
              onFocus={() => setActiveIdx(i)}
              onBlur={() => setActiveIdx((cur) => (cur === i ? null : cur))}
            />
          );
        })}
      </svg>
    </div>
  );
}

export const KpiCards: React.FC = () => {
  const {
    result,
    metric,
    txTypes,
    line,
    lines,
    brands,
    items,
    driverLevel,
    showReturns,
    setShowReturns,
  } = useDashboardStore(
    useShallow((s) => ({
      result: s.result,
      metric: s.metric,
      txTypes: s.txTypes,
      line: s.line,
      lines: s.lines,
      brands: s.brands,
      items: s.items,
      driverLevel: s.driverLevel,
      showReturns: s.showReturns,
      setShowReturns: s.setShowReturns,
    }))
  );

  if (!result) return null;

  const cells = metricCells(result.totals, metric);
  const companionMetric: Metric = metric === 'units' ? 'value' : 'units';
  const companionCells = metricCells(result.totals, companionMetric);
  const unitLabel = metricUnitLabel(metric);
  const gText = fmtGrowth(cells.growth);

  const isUp = cells.status === 'growing' || cells.status === 'new';
  const isDown = cells.status === 'declining' || cells.status === 'lost';

  const hasProductFilter =
    lines.length > 0 || Boolean(line) || brands.length > 0 || items.length > 0;
  const portfolioShare = computePortfolioShare(
    result.totals,
    result.linesTotal,
    metric,
    hasProductFilter
  );

  const latestPace = computeLatestMonthPace(result.months, cells.growth, metric);
  const monthlyAvgDelta = computeMonthlyAvgDelta(result.months, cells.delta, metric);

  const driverRows = result.insights.byLevel[driverLevel] ?? [];
  const rankedDrivers = rankDrivers(driverRows, metric, 1);
  const topContrib = rankedDrivers.contributors[0];
  const topDetractor = rankedDrivers.detractors[0];
  const topContribDelta = topContrib
    ? metric === 'units'
      ? topContrib.unitsDelta
      : topContrib.valueDelta
    : 0;
  const topContribPp = topContrib
    ? metric === 'units'
      ? topContrib.unitsContribPp
      : topContrib.valueContribPp
    : null;
  const topDetractorDelta = topDetractor
    ? metric === 'units'
      ? topDetractor.unitsDelta
      : topDetractor.valueDelta
    : 0;
  const topDetractorPp = topDetractor
    ? metric === 'units'
      ? topDetractor.unitsContribPp
      : topDetractor.valueContribPp
    : null;

  const ci = result.customerInsights.byMetric[metric];
  const activeGrowth = growth(ci.active.pyCount, ci.active.cyCount);
  const avgGrowth = growth(ci.avgPerActive.py, ci.avgPerActive.cy);
  const activeIsUp = ci.active.cyCount >= ci.active.pyCount;

  const bothTxTypesIncluded = txTypes.includes('Sales') && txTypes.includes('Return Sales');
  const ret = computeReturnsSummary(
    result.totals,
    result.grossTotals,
    metric,
    bothTxTypesIncluded
  );

  return (
    <section
      aria-label="Key Performance Indicators"
      aria-live="polite"
      className="relative z-20 grid grid-cols-5 items-stretch gap-2 xl:gap-2.5"
    >
      {/* 1. Current Period (with Prior Period, Portfolio Share & Companion Metric) */}
      <div className="glass-panel relative flex min-w-0 flex-col justify-between rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-white/95 via-cyan-50/40 to-sky-50/50 p-2.5 xl:p-3 hover:z-30 focus-within:z-30 dark:border-cyan-500/30 dark:from-slate-900/95 dark:via-cyan-950/35 dark:to-sky-950/30">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600" />
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-cyan-950/80 dark:text-cyan-200">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate" title={`Current Period (${result.period.cyLabel})`}>
              Current ({result.period.cyLabel})
            </span>
            <KpiInfoTooltip
              id="kpi-tip-current-period"
              title="Current Period"
              meaning="Net sales (Sales less Return Sales, excluding Bonus) in the selected period and metric, paired with the prior-year comparison and companion metric."
              formula={`CY = Σ Net (${unitLabel}) · Portfolio Share (when Product-filtered) = Filtered CY ÷ All-Lines CY`}
              alignClass="left-0"
            />
          </div>
          <span className="shrink-0 rounded-md bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-800 ring-1 ring-cyan-500/25 dark:bg-cyan-500/25 dark:text-cyan-200">
            {metric === 'units' ? 'Units' : 'EGP'}
          </span>
        </div>

        <div
          className="mt-1 truncate text-base font-extrabold leading-tight tracking-tight text-slate-900 tabular-nums dark:text-white lg:text-lg xl:text-xl 2xl:text-2xl"
          title={fmtMetric(cells.cy, metric)}
        >
          {fmtMetric(cells.cy, metric)}
        </div>

        <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
          <div className="flex items-center justify-between gap-1">
            <span
              className="truncate font-medium"
              title={`Prior (${result.period.pyLabel}): ${fmtMetric(cells.py, metric)}`}
            >
              Prior ({result.period.pyLabel}):{' '}
              <span className="font-semibold text-violet-700 dark:text-violet-300">
                {fmtMetric(cells.py, metric)}
              </span>
            </span>
            {portfolioShare && (
              <span
                className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 ring-1 ring-indigo-500/25 dark:bg-indigo-500/25 dark:text-indigo-200"
                title={`Portfolio share: CY ${fmtPct(portfolioShare.cyShare)}${
                  portfolioShare.pyShare !== null
                    ? ` · PY ${fmtPct(portfolioShare.pyShare)} (${fmtPp(portfolioShare.deltaPp)})`
                    : ''
                }`}
              >
                {fmtPct(portfolioShare.cyShare)} share
              </span>
            )}
          </div>
          <div
            className="truncate font-medium text-slate-600 dark:text-slate-300"
            title={`${companionMetric === 'units' ? 'Units' : 'Value'}: ${fmtMetric(
              companionCells.cy,
              companionMetric
            )} (PY ${fmtMetric(companionCells.py, companionMetric)}, YoY ${fmtGrowth(
              companionCells.growth
            )})`}
          >
            {companionMetric === 'units' ? 'Units' : 'Value'}:{' '}
            <span className="font-semibold">
              {fmtCompactWithUnit(companionCells.cy, companionMetric)}
            </span>{' '}
            <span className="font-bold text-slate-700 dark:text-slate-200">
              ({fmtGrowth(companionCells.growth)})
            </span>
          </div>
        </div>
      </div>

      {/* 2. YoY Growth % (with Latest-Month Pace & Interactive Sparkline) */}
      <div
        className={`glass-panel relative flex min-w-0 flex-col justify-between rounded-2xl border p-2.5 xl:p-3 hover:z-30 focus-within:z-30 ${
          isUp
            ? 'border-emerald-200/80 bg-gradient-to-br from-white/95 via-emerald-50/40 to-teal-50/50 dark:border-emerald-500/30 dark:from-slate-900/95 dark:via-emerald-950/35 dark:to-teal-950/30'
            : isDown
              ? 'border-rose-200/80 bg-gradient-to-br from-white/95 via-rose-50/40 to-pink-50/50 dark:border-rose-500/30 dark:from-slate-900/95 dark:via-rose-950/35 dark:to-pink-950/30'
              : 'border-slate-200/80 dark:border-slate-800/80'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r ${
            isUp
              ? 'from-emerald-500 via-teal-500 to-cyan-500'
              : isDown
                ? 'from-rose-500 via-pink-500 to-orange-500'
                : 'from-slate-400 to-slate-500'
          }`}
        />
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate">YoY Growth %</span>
            <KpiInfoTooltip
              id="kpi-tip-yoy-growth-pct"
              title="YoY Growth %"
              meaning="Year-over-year percentage change vs. the same prior-year period, plus latest-month momentum compared to the period average (±2pp band)."
              formula="YoY % = (CY − PY) ÷ |PY| · Pace = Latest Month YoY % − Period YoY %"
              alignClass="left-0"
            />
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold shadow-sm ${
              isUp
                ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-500/25 dark:text-emerald-300'
                : isDown
                  ? 'bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/25 dark:text-rose-300'
                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
            }`}
          >
            {cells.growth.kind === 'new' ? (
              <Sparkles className="h-2.5 w-2.5" />
            ) : isUp ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : isDown ? (
              <ArrowDownRight className="h-3 w-3" />
            ) : (
              <Minus className="h-2.5 w-2.5" />
            )}
            {cells.status.toUpperCase()}
          </span>
        </div>

        <div
          className={`mt-1 flex items-baseline gap-1 truncate text-base font-extrabold leading-tight tracking-tight tabular-nums lg:text-lg xl:text-xl 2xl:text-2xl ${
            isUp
              ? 'text-emerald-600 dark:text-emerald-400'
              : isDown
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
          }`}
          title={`YoY Growth %: ${gText}`}
        >
          <span>{isUp && cells.growth.kind === 'pct' ? '▲' : isDown ? '▼' : ''}</span>
          <span className="truncate">{gText}</span>
        </div>

        <div className="mt-1.5 space-y-0.5">
          {latestPace ? (
            <div className="flex items-center justify-between gap-1 text-[10px] leading-tight tabular-nums">
              <span
                className="truncate font-medium text-slate-600 dark:text-slate-300"
                title={`${latestPace.label}: CY ${fmtMetric(latestPace.cy, metric)} vs PY ${fmtMetric(
                  latestPace.py,
                  metric
                )} (${fmtGrowth(latestPace.growth)})`}
              >
                {latestPace.label}:{' '}
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {fmtGrowth(latestPace.growth)}
                </span>
              </span>
              {latestPace.pace && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    latestPace.pace === 'accelerating'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300'
                      : latestPace.pace === 'slowing'
                        ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                        : 'bg-slate-500/15 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {latestPace.pace === 'accelerating'
                    ? 'Accelerating'
                    : latestPace.pace === 'slowing'
                      ? 'Slowing'
                      : 'On pace'}
                </span>
              )}
            </div>
          ) : (
            <div className="truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-400">
              {result.period.cyLabel} vs {result.period.pyLabel}
            </div>
          )}

          <MonthlySparkline months={result.months} metric={metric} />
        </div>
      </div>

      {/* 3. YoY Growth (Δ) (with Monthly Avg Δ, Top Driver/Detractor & Drivers shortcut) */}
      <div
        className={`glass-panel relative flex min-w-0 flex-col justify-between rounded-2xl border p-2.5 xl:p-3 hover:z-30 focus-within:z-30 ${
          isUp
            ? 'border-teal-200/80 bg-gradient-to-br from-white/95 via-teal-50/40 to-emerald-50/50 dark:border-teal-500/30 dark:from-slate-900/95 dark:via-teal-950/35 dark:to-emerald-950/30'
            : isDown
              ? 'border-orange-200/80 bg-gradient-to-br from-white/95 via-orange-50/40 to-rose-50/50 dark:border-orange-500/30 dark:from-slate-900/95 dark:via-orange-950/35 dark:to-rose-950/30'
              : 'border-slate-200/80 dark:border-slate-800/80'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r ${
            isUp
              ? 'from-teal-500 via-emerald-500 to-green-500'
              : isDown
                ? 'from-orange-500 via-rose-500 to-red-500'
                : 'from-slate-400 to-slate-500'
          }`}
        />
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate">YoY Growth (Δ)</span>
            <KpiInfoTooltip
              id="kpi-tip-yoy-growth-delta"
              title="YoY Growth (Δ)"
              meaning="Absolute year-over-year net change alongside the monthly average pace and the top positive/negative drivers at the active Growth Drivers level."
              formula="YoY Δ = CY − PY · Monthly Avg Δ = YoY Δ ÷ Active Months"
              alignClass="left-0"
            />
          </div>
          {monthlyAvgDelta && (
            <span
              className="shrink-0 rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-indigo-700 ring-1 ring-indigo-500/20 dark:bg-indigo-500/20 dark:text-indigo-300"
              title={`Monthly Avg Δ across ${monthlyAvgDelta.monthCount} active months: ${fmtSigned(
                monthlyAvgDelta.avgDelta,
                metric
              )}/mo`}
            >
              {fmtSignedCompact(monthlyAvgDelta.avgDelta, metric)}/mo
            </span>
          )}
        </div>

        <div
          className={`mt-1 truncate text-base font-extrabold leading-tight tracking-tight tabular-nums lg:text-lg xl:text-xl 2xl:text-2xl ${
            isUp
              ? 'text-emerald-600 dark:text-emerald-400'
              : isDown
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
          }`}
          title={fmtSigned(cells.delta, metric)}
        >
          {fmtSigned(cells.delta, metric)}
        </div>

        <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight tabular-nums">
          <div className="flex items-center justify-between gap-1">
            {topContrib ? (
              <span
                className="truncate font-medium text-emerald-700 dark:text-emerald-300"
                title={`Top ${DRIVER_LEVEL_LABEL[driverLevel]} driver: ${topContrib.label} (${fmtSigned(
                  topContribDelta,
                  metric
                )}, ${fmtPp(topContribPp)})`}
              >
                <span className="font-bold">▲ {topContrib.label}</span>{' '}
                {fmtSignedCompact(topContribDelta, metric)} ({fmtPp(topContribPp)})
              </span>
            ) : (
              <span className="truncate font-medium text-slate-500 dark:text-slate-400">
                No positive {DRIVER_LEVEL_LABEL[driverLevel].toLowerCase()}
              </span>
            )}
            <button
              type="button"
              onClick={() => scrollAndExpand('expand-drivers', 'section-drivers')}
              className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-500/15 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-indigo-300"
              title={`Expand Growth Drivers (${DRIVER_LEVEL_LABEL[driverLevel]})`}
            >
              Drivers
              <ArrowRight className="h-2.5 w-2.5" />
            </button>
          </div>
          <div className="truncate font-medium">
            {topDetractor ? (
              <span
                className="text-rose-700 dark:text-rose-300"
                title={`Top ${DRIVER_LEVEL_LABEL[driverLevel]} detractor: ${topDetractor.label} (${fmtSigned(
                  topDetractorDelta,
                  metric
                )}, ${fmtPp(topDetractorPp)})`}
              >
                <span className="font-bold">▼ {topDetractor.label}</span>{' '}
                {fmtSignedCompact(topDetractorDelta, metric)} ({fmtPp(topDetractorPp)})
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                No detractors ({DRIVER_LEVEL_LABEL[driverLevel]})
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4. Active Customers (with Avg/Active, Customer Movement & Dynamics shortcut) */}
      <div className="glass-panel relative flex min-w-0 flex-col justify-between rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white/95 via-indigo-50/40 to-violet-50/50 p-2.5 xl:p-3 hover:z-30 focus-within:z-30 dark:border-indigo-500/30 dark:from-slate-900/95 dark:via-indigo-950/35 dark:to-violet-950/30">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500" />
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-indigo-950/80 dark:text-indigo-200">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate">Active Customers</span>
            <KpiInfoTooltip
              id="kpi-tip-kpi-active-customers"
              title="Active Customers"
              meaning="Distinct customers with positive net purchases (CY > 0), average volume/spend per active account, and new vs. lost customer counts."
              formula="CY Active = Count(CY > 0) · Avg/Active = Total CY ÷ CY Active"
              alignClass="right-0"
            />
          </div>
          <span
            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
              activeIsUp
                ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-500/25 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/25 dark:text-rose-300'
            }`}
            title={`Active customers YoY: PY ${ci.active.pyCount.toLocaleString(
              'en-US'
            )} → CY ${ci.active.cyCount.toLocaleString('en-US')}`}
          >
            {fmtGrowth(activeGrowth)}
          </span>
        </div>

        <div
          className="mt-1 truncate text-base font-extrabold leading-tight tracking-tight text-slate-900 tabular-nums dark:text-white lg:text-lg xl:text-xl 2xl:text-2xl"
          title={`${ci.active.cyCount.toLocaleString('en-US')} active customers in ${result.period.cyLabel}`}
        >
          {ci.active.cyCount.toLocaleString('en-US')}
        </div>

        <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
          <div className="flex items-center justify-between gap-1">
            <span
              className="truncate font-medium text-slate-600 dark:text-slate-300"
              title={`Avg / Active: CY ${fmtMetric(ci.avgPerActive.cy, metric)} · PY ${fmtMetric(
                ci.avgPerActive.py,
                metric
              )} (${fmtGrowth(avgGrowth)})`}
            >
              Avg:{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {fmtCompactWithUnit(ci.avgPerActive.cy, metric)}
              </span>{' '}
              <span className="font-bold">({fmtGrowth(avgGrowth)})</span>
            </span>
            <button
              type="button"
              onClick={() => scrollAndExpand('expand-customer-dynamics', 'section-customer-dynamics')}
              className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold text-fuchsia-700 hover:bg-fuchsia-500/15 focus:outline-none focus:ring-2 focus:ring-fuchsia-500 dark:text-fuchsia-300"
              title="Expand Customer Dynamics"
            >
              Dynamics
              <ArrowRight className="h-2.5 w-2.5" />
            </button>
          </div>
          <div
            className="truncate font-medium"
            title={`PY Active: ${ci.active.pyCount.toLocaleString(
              'en-US'
            )} · Retained: ${ci.active.bothCount.toLocaleString(
              'en-US'
            )} · New: ${ci.segments.new.count.toLocaleString(
              'en-US'
            )} · Lost: ${ci.segments.lost.count.toLocaleString('en-US')}`}
          >
            PY {ci.active.pyCount.toLocaleString('en-US')} ·{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              +{ci.segments.new.count.toLocaleString('en-US')} new
            </span>{' '}
            ·{' '}
            <span className="font-semibold text-rose-700 dark:text-rose-300">
              −{ci.segments.lost.count.toLocaleString('en-US')} lost
            </span>
          </div>
        </div>
      </div>

      {/* 5. Returns Rate (Metric-Synced, Elevated Alert & Table Toggle) */}
      <div
        className={`glass-panel relative flex min-w-0 flex-col justify-between rounded-2xl border p-2.5 xl:p-3 hover:z-30 focus-within:z-30 ${
          ret.elevated
            ? 'border-rose-300/90 bg-gradient-to-br from-white/95 via-rose-50/50 to-orange-50/40 dark:border-rose-500/40 dark:from-slate-900/95 dark:via-rose-950/35 dark:to-orange-950/25'
            : 'border-amber-200/80 bg-gradient-to-br from-white/95 via-amber-50/40 to-orange-50/40 dark:border-amber-500/30 dark:from-slate-900/95 dark:via-amber-950/25 dark:to-slate-900/90'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r ${
            ret.elevated
              ? 'from-rose-500 via-red-500 to-orange-500'
              : 'from-amber-500 via-orange-500 to-yellow-500'
          }`}
        />
        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <div className="flex min-w-0 items-center gap-1">
            <span className="truncate">Returns Rate</span>
            <KpiInfoTooltip
              id="kpi-tip-returns-rate"
              title="Returns Rate"
              meaning="Share of gross sales offset by Return Sales in the active metric. Highlighted when CY rate exceeds 1.25× PY rate (and is ≥ 1%)."
              formula={`Returns % = (−Return Sales) ÷ Gross Sales × 100 (${unitLabel})`}
              alignClass="right-0"
            />
          </div>
          {ret.elevated ? (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/25 dark:text-rose-300"
              title="Elevated: CY returns rate exceeds 1.25× PY rate (and is ≥ 1%)"
            >
              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
              Elevated
            </span>
          ) : !ret.available ? (
            <span className="shrink-0 rounded-md bg-slate-500/15 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Excluded
            </span>
          ) : (
            <span className="shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-500/25 dark:bg-amber-500/25 dark:text-amber-200">
              {metric === 'units' ? 'Units' : 'EGP'}
            </span>
          )}
        </div>

        <div
          className={`mt-1 truncate text-base font-extrabold leading-tight tracking-tight tabular-nums lg:text-lg xl:text-xl 2xl:text-2xl ${
            ret.elevated
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}
          title={
            ret.cyRatePct !== null
              ? `CY Returns Rate: ${fmtPct(ret.cyRatePct / 100)}`
              : 'Returns rate unavailable'
          }
        >
          {ret.cyRatePct !== null ? fmtPct(ret.cyRatePct / 100) : '–'}
        </div>

        <div className="mt-1.5 space-y-0.5 text-[10px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
          <div className="flex items-center justify-between gap-1">
            {ret.available ? (
              <span
                className="truncate font-medium"
                title={`PY Returns Rate: ${
                  ret.pyRatePct !== null ? fmtPct(ret.pyRatePct / 100) : '–'
                }${ret.deltaPp !== null ? ` · Shift ${fmtPp(ret.deltaPp)}` : ''}`}
              >
                PY:{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {ret.pyRatePct !== null ? fmtPct(ret.pyRatePct / 100) : '–'}
                </span>
                {ret.deltaPp !== null && (
                  <span
                    className={`ml-1 font-bold ${
                      ret.deltaPp > 0.5
                        ? 'text-rose-600 dark:text-rose-400'
                        : ret.deltaPp < -0.5
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ({fmtPp(ret.deltaPp)})
                  </span>
                )}
              </span>
            ) : (
              <span className="truncate font-medium">Return Sales excluded</span>
            )}
            {bothTxTypesIncluded && (
              <button
                type="button"
                aria-pressed={showReturns}
                onClick={() => setShowReturns(!showReturns)}
                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-rose-500 ${
                  showReturns
                    ? 'bg-rose-500/20 text-rose-800 ring-1 ring-rose-500/30 dark:text-rose-200'
                    : 'bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-300'
                }`}
                title="Toggle Returns % column in stacked level tables"
              >
                {showReturns ? 'In tables ✓' : 'Show in tables'}
              </button>
            )}
          </div>

          <div
            className="truncate font-medium"
            title={
              ret.available
                ? `CY Returns: ${fmtMetric(ret.cyReturnsAbs, metric)} · CY Gross: ${fmtMetric(
                    ret.cyGross,
                    metric
                  )} | PY Returns: ${fmtMetric(ret.pyReturnsAbs, metric)} · PY Gross: ${fmtMetric(
                    ret.pyGross,
                    metric
                  )}`
                : 'Enable both Sales and Return Sales transaction types to track returns rate'
            }
          >
            {ret.available ? (
              <>
                Ret:{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {fmtCompactWithUnit(ret.cyReturnsAbs, metric)}
                </span>{' '}
                · Gross:{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {fmtCompactWithUnit(ret.cyGross, metric)}
                </span>
              </>
            ) : (
              'Enable Return Sales to track'
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
