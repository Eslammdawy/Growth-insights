import React, { useMemo, useTransition } from 'react';
import { RotateCcw, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useShallow } from 'zustand/react/shallow';
import { CHART_LEVELS, LEVEL_LABEL, Level } from '../lib/aggregate';
import { fmtCompact, fmtGrowth, fmtMetric, fmtPct1, fmtSigned } from '../lib/format';
import { METRIC_LABEL, deriveRow, shareOfTotal } from '../lib/metrics';
import { SHARED_PALETTE } from '../lib/palette';
import { useDashboardStore } from '../store/useDashboardStore';

export const GrowthChart: React.FC = () => {
  const [, startTransition] = useTransition();

  const {
    result,
    metric,
    chartLevel,
    setChartLevel,
    theme,
    drill,
    resetFilters,
  } = useDashboardStore(
    useShallow((s) => ({
      result: s.result,
      metric: s.metric,
      chartLevel: s.chartLevel,
      setChartLevel: s.setChartLevel,
      theme: s.theme,
      drill: s.drill,
      resetFilters: s.resetFilters,
    }))
  );

  const rows = result?.levels[chartLevel] ?? [];

  const chartData = useMemo(() => {
    if (!result || rows.length === 0) return [];
    const totalCy = metric === 'units' ? result.totals.cyQ : result.totals.cyV;
    return rows
      .map((r) => {
        const d = deriveRow(r.sums, metric);
        const share = shareOfTotal(metric === 'units' ? r.sums.cyQ : r.sums.cyV, totalCy);
        return {
          name: r.label.length > 18 ? r.label.slice(0, 17) + '…' : r.label,
          fullName: r.label,
          py: d.py,
          cy: d.cy,
          val: d.delta,
          delta: d.delta,
          growth: d.growth,
          growthText: fmtGrowth(d.growth),
          share,
          shareText: fmtPct1(share),
        };
      })
      .filter((x) => Number.isFinite(x.val) && x.val !== 0)
      .sort((a, b) => b.val - a.val)
      .slice(0, 10);
  }, [rows, result, metric]);

  if (!result || chartData.length === 0) {
    return (
      <div className="glass-panel flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-slate-200/70 p-6 text-center dark:border-slate-800/80">
        <TrendingUp className="h-8 w-8 text-slate-400 dark:text-slate-500" />
        <h3 className="mt-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          YoY Growth Chart ({LEVEL_LABEL[chartLevel]})
        </h3>
        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
          No non-zero YoY growth entries available for the current level and filter selection.
        </p>
        {drill.length > 0 && (
          <button
            type="button"
            onClick={() => startTransition(() => resetFilters())}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </button>
        )}
      </div>
    );
  }

  const isDark = theme === 'dark';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.25)';
  const axisColor = isDark ? '#cbd5e1' : '#334155';
  const hasNeg = chartData.some((d) => d.val < 0);

  const textSummary = chartData
    .slice(0, 5)
    .map(
      (d) =>
        `${d.fullName}: ${fmtSigned(d.delta, metric)} (${fmtGrowth(d.growth)}${d.share !== null ? `, ${d.shareText} CY share` : ''})`
    )
    .join('; ');

  return (
    <div className="glass-panel relative flex h-full flex-col overflow-hidden rounded-2xl border border-indigo-200/70 p-3.5 dark:border-slate-800/80">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-rose-500" />

      <p className="sr-only">
        Top {chartData.length} {LEVEL_LABEL[chartLevel]}s by {METRIC_LABEL[metric]} YoY Δ: {textSummary}.
      </p>

      <div className="mb-2 flex min-h-[26px] items-center justify-between gap-2">
        <h2
          title={`${LEVEL_LABEL[chartLevel]} level ranked by YoY Δ`}
          className="min-w-0 truncate whitespace-nowrap text-xs font-extrabold uppercase tracking-wider text-indigo-950 dark:text-indigo-200"
        >
          Top {chartData.length} by {METRIC_LABEL[metric]} YoY Δ
        </h2>

        <select
          value={chartLevel}
          onChange={(e) => setChartLevel(e.target.value as Level)}
          aria-label="Chart level selection"
          className="shrink-0 rounded-lg border border-indigo-200/80 bg-white/85 px-2.5 py-0.5 text-xs font-bold text-indigo-900 focus:outline-none dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-indigo-200"
        >
          {CHART_LEVELS.map((lvl) => (
            <option key={lvl} value={lvl} className="bg-white dark:bg-slate-900">
              {LEVEL_LABEL[lvl]}
            </option>
          ))}
        </select>
      </div>

      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 2, right: 88, left: 4, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(v) => fmtCompact(v)}
              tick={{ fill: axisColor, fontSize: 10 }}
              axisLine={{ stroke: gridColor }}
              tickLine={false}
              domain={[
                (dataMin: number) => (dataMin < 0 ? dataMin * 1.08 : 0),
                (dataMax: number) => (dataMax > 0 ? dataMax * 1.35 : hasNeg ? 0 : 1),
              ]}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={115}
              tick={{ fill: axisColor, fontSize: 11, fontWeight: 500 }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke={axisColor} strokeOpacity={0.4} />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? '#0f172a' : '#ffffff',
                borderColor: isDark ? '#4f46e5' : '#c7d2fe',
                borderRadius: '0.75rem',
                fontSize: '12px',
              }}
              formatter={(_: unknown, __: unknown, item: { payload?: (typeof chartData)[number] }) => {
                const p = item.payload;
                if (!p) return ['', ''];
                return [
                  `${fmtSigned(p.delta, metric)} (${fmtGrowth(p.growth)}) · CY: ${fmtMetric(p.cy, metric)} · CY Share: ${p.shareText}`,
                  p.fullName,
                ];
              }}
            />
            <Bar dataKey="val" radius={[0, 6, 6, 0]} maxBarSize={16}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={
                    entry.val >= 0
                      ? isDark
                        ? SHARED_PALETTE.upLight
                        : SHARED_PALETTE.up
                      : isDark
                        ? SHARED_PALETTE.downLight
                        : SHARED_PALETTE.down
                  }
                />
              ))}
              <LabelList
                content={(props: {
                  x?: number | string;
                  y?: number | string;
                  width?: number | string;
                  height?: number | string;
                  index?: number;
                }) => {
                  const { x = 0, y = 0, width = 0, height = 0, index = 0 } = props;
                  const entry = chartData[index];
                  if (!entry || !entry.growthText) return null;
                  const numX = Number(x);
                  const numY = Number(y);
                  const numW = Number(width);
                  const numH = Number(height);
                  // Place negative-bar labels to the right of the 0 reference line so they don't overlap Y-axis labels.
                  const posX = (numW >= 0 ? numX + numW : numX) + 6;
                  const isGrowthPositive =
                    entry.growth.kind === 'pct'
                      ? entry.growth.value >= 0
                      : entry.growth.kind === 'new';
                  const fill = isGrowthPositive
                    ? isDark
                      ? SHARED_PALETTE.upLight
                      : SHARED_PALETTE.up
                    : isDark
                      ? SHARED_PALETTE.downLight
                      : SHARED_PALETTE.down;

                  return (
                    <text
                      x={posX}
                      y={numY + numH / 2}
                      textAnchor="start"
                      dominantBaseline="central"
                      fill={fill}
                      fontSize={10}
                      fontWeight={700}
                      className="tabular-nums select-none"
                    >
                      {entry.growthText}
                      {entry.share !== null && (
                        <tspan fill={isDark ? '#94a3b8' : '#64748b'} fontWeight={600}>
                          {` (${entry.shareText})`}
                        </tspan>
                      )}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
