import React from 'react';
import { fmtCompact } from '../../lib/format';
import { Metric } from '../../lib/metrics';
import { CY_POS_RAMP, MapMode, computeSizeLegendStops } from '../../lib/mapData';

interface MapLegendProps {
  mode: MapMode;
  metric: Metric;
  maxSizeMetric: number;
  hiddenOnMobile?: boolean;
}

export const MapLegend: React.FC<MapLegendProps> = ({
  mode,
  metric,
  maxSizeMetric,
  hiddenOnMobile = false,
}) => {
  const stops = computeSizeLegendStops(maxSizeMetric, 5, 22);
  const title =
    mode === 'yoy'
      ? `YoY Growth · ${metric === 'units' ? 'Units' : 'Value'} (Area ∝ |Δ|)`
      : `CY ${metric === 'units' ? 'Units' : 'Value'} (Area ∝ Sales)`;

  return (
    <div
      className={`${
        hiddenOnMobile ? 'hidden sm:block' : 'block'
      } glass-panel pointer-events-auto absolute bottom-[68px] left-3 z-20 min-w-[186px] max-w-[240px] rounded-xl border border-slate-200/90 px-3 py-2.5 text-[11px] text-slate-700 shadow-lg dark:border-slate-700/80 dark:text-slate-200 sm:bottom-10`}
    >
      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {title}
      </div>

      {mode === 'yoy' ? (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-white bg-[#059669] shadow-sm dark:border-slate-900" />
            <span>Growing (&gt; +5%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-white bg-[#64748b] shadow-sm dark:border-slate-900" />
            <span>Stable (±5%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-white bg-[#e11d48] shadow-sm dark:border-slate-900" />
            <span>Declining (&lt; −5%)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 border-[#f59e0b] bg-[#10b981] text-[9px] font-black leading-none text-white">
              +
            </span>
            <span>New (PY = 0)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 border-[#e11d48] bg-[#fff1f2] text-[9px] font-black leading-none text-[#be123c] dark:bg-[#4c0519] dark:text-[#fda4af]">
              ×
            </span>
            <span>Lost (CY = 0)</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div>
            <div
              className="mb-0.5 h-2 rounded-full"
              style={{
                background: `linear-gradient(90deg, ${CY_POS_RAMP.join(', ')})`,
              }}
            />
            <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
              <span>Low</span>
              <span>Positive CY</span>
              <span>High</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2 border-[#991b1b] bg-[#ef4444] text-[10px] font-black leading-none text-white">
              −
            </span>
            <span>Net Negative (Returns)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-[#475569] bg-[#94a3b8]" />
            <span>Net Zero</span>
          </div>
        </div>
      )}

      {stops.length > 0 && (
        <div className="mt-2 border-t border-slate-200/80 pt-2 dark:border-slate-700/80">
          <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {mode === 'yoy' ? 'Circle Size (|YoY Δ|)' : 'Circle Size (|CY|)'}
          </div>
          <div className="flex items-end justify-around gap-2 pt-0.5">
            {stops.map((s) => {
              const d = Math.round(s.radius * 2);
              return (
                <div key={s.value} className="flex flex-col items-center gap-0.5">
                  <span
                    className="inline-block rounded-full border border-slate-400 bg-slate-200/50 dark:border-slate-500 dark:bg-slate-700/40"
                    style={{ width: d, height: d }}
                  />
                  <span className="text-[9.5px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {fmtCompact(s.value)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
