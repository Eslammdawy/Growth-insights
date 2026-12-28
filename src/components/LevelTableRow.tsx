import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  Filter,
  Loader2,
  Network,
  Package,
  Sparkles,
} from 'lucide-react';
import { GroupRow, ItemTarget, Level } from '../lib/aggregate';
import { fmtGrowth, fmtMetric, fmtPct, fmtPp, fmtSigned } from '../lib/format';
import {
  ACTIVE_OTHER_PERIOD_LABEL,
  DerivedRow,
  Metric,
  activeOtherPeriodMonths,
  contributionPp,
  formatActiveOtherPeriodTooltip,
  isRowReturnsFlagged,
  returnsRateForMetric,
} from '../lib/metrics';

export type SortId = 'label' | 'py' | 'cy' | 'delta' | 'growth' | 'contrib' | 'returns';

/** One rendered line of the level table. */
export type FlatRow =
  | { kind: 'row' | 'chain' | 'item'; key: string; row: GroupRow; d: DerivedRow; depth: number; target?: ItemTarget }
  | { kind: 'status'; key: string; depth: number; state: 'loading' | 'error' | 'empty'; retry?: () => void };

export const CHAINS_SUFFIX = '#chains';

function OthersBadge({ others, fieldName }: { others?: string[]; fieldName: string }) {
  if (!others || others.length === 0) return null;
  return (
    <span
      title={`Prior / other ${fieldName} values: ${others.join(', ')}`}
      className="ml-1.5 inline-flex cursor-help items-center rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-500/30 dark:text-amber-300 tabular-nums"
    >
      +{others.length}
    </span>
  );
}

export function sortValue(r: { row: GroupRow; d: DerivedRow }, id: SortId, totalPy: number, metric: Metric): number | string {
  switch (id) {
    case 'label':
      return r.row.label;
    case 'py':
      return r.d.py ?? -Infinity;
    case 'cy':
      return r.d.cy ?? -Infinity;
    case 'delta':
      return r.d.delta;
    case 'growth':
      return r.d.growth.kind === 'new' ? Infinity : r.d.growth.kind === 'none' ? -Infinity : r.d.growth.value;
    case 'contrib': {
      const pp = contributionPp(r.d.delta, totalPy);
      return pp !== null ? pp : r.d.delta;
    }
    case 'returns': {
      const rate = returnsRateForMetric(r.row.sums, r.row.gross, metric, 'cy');
      return rate !== null ? rate : -Infinity;
    }
  }
}

export function sortList<T extends { row: GroupRow; d: DerivedRow }>(
  list: T[],
  id: SortId,
  desc: boolean,
  totalPy: number,
  metric: Metric,
): T[] {
  const dir = desc ? -1 : 1;
  return [...list].sort((a, b) => {
    const va = sortValue(a, id, totalPy, metric);
    const vb = sortValue(b, id, totalPy, metric);
    if (typeof va === 'string' || typeof vb === 'string') return dir * String(va).localeCompare(String(vb));
    const na = Number.isNaN(va);
    const nb = Number.isNaN(vb);
    if (na || nb) return na && nb ? a.row.label.localeCompare(b.row.label) : na ? 1 : -1;
    if (va === vb) return a.row.label.localeCompare(b.row.label);
    return va > vb ? dir : -dir;
  });
}

export interface LevelTableRowProps {
  fr: FlatRow;
  rowIndex: number;
  level: Level;
  metric: Metric;
  colCount: number;
  maxMag: number;
  totalPy: number;
  showReturns: boolean;
  portfolioReturnsRatePct: number | null;
  itemsOpen: boolean;
  chainsOpen: boolean;
  onToggle: (key: string, target?: ItemTarget) => void;
  onFilter: (r: GroupRow) => void;
}

export const LevelTableRow = React.memo<LevelTableRowProps>(function LevelTableRow({
  fr,
  rowIndex,
  level,
  metric,
  colCount,
  maxMag,
  totalPy,
  showReturns,
  portfolioReturnsRatePct,
  itemsOpen,
  chainsOpen,
  onToggle,
  onFilter,
}) {
  if (fr.kind === 'status') {
    return (
      <tr aria-rowindex={rowIndex} className="bg-slate-50/70 dark:bg-slate-900/40">
        <td colSpan={colCount} className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400" style={{ paddingLeft: 16 + fr.depth * 22 }}>
          {fr.state === 'loading' ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" /> Loading items…
            </span>
          ) : fr.state === 'empty' ? (
            'No items'
          ) : (
            <span>
              Could not load items.{' '}
              {fr.retry && (
                <button type="button" onClick={fr.retry} className="font-semibold text-sky-600 hover:underline dark:text-sky-400">
                  Retry
                </button>
              )}
            </span>
          )}
        </td>
      </tr>
    );
  }

  const { row: r, d, depth, kind } = fr;
  const isItem = kind === 'item';
  const isUp = d.status === 'growing' || d.status === 'new';
  const isDown = d.status === 'declining' || d.status === 'lost';
  const tone = isUp
    ? 'text-emerald-600 dark:text-emerald-400'
    : isDown
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-slate-500';
  const barWidth = Math.min(100, Math.round((Math.abs(d.delta) / maxMag) * 100));
  const contribPp = contributionPp(d.delta, totalPy);
  const contribHalfWidth = Math.min(50, Math.round((Math.abs(d.delta) / maxMag) * 50));
  const otherPeriodMonths =
    level === 'customer' && kind === 'row' && depth === 0
      ? activeOtherPeriodMonths(r, metric)
      : undefined;

  return (
    <tr
      aria-rowindex={rowIndex}
      onClick={isItem ? undefined : () => onToggle(r.id, fr.target)}
      className={`group transition-colors ${isItem ? '' : 'cursor-pointer'} ${
        depth === 0
          ? rowIndex % 2 === 0
            ? 'bg-white/60 hover:bg-indigo-500/10 dark:bg-slate-900/35 dark:hover:bg-indigo-500/20'
            : 'bg-indigo-50/40 hover:bg-indigo-500/10 dark:bg-indigo-950/20 dark:hover:bg-indigo-500/20'
          : isItem
            ? 'bg-cyan-50/55 hover:bg-cyan-500/15 dark:bg-cyan-950/25 dark:hover:bg-cyan-500/20'
            : 'bg-violet-50/60 hover:bg-violet-500/15 dark:bg-violet-950/30 dark:hover:bg-violet-500/20'
      }`}
    >
      {/* Label */}
      <td className="px-3 py-1.5 align-middle">
        <div className="flex items-center justify-between gap-2" style={{ paddingLeft: depth * 22 }}>
          <div
            className={`flex min-w-0 items-center gap-1.5 ${
              depth === 0 ? 'font-semibold text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {isItem ? (
              <Package className="h-3.5 w-3.5 shrink-0 text-cyan-500 dark:text-cyan-400" />
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(r.id, fr.target);
                }}
                aria-expanded={itemsOpen}
                aria-label={`${itemsOpen ? 'Hide' : 'Show'} items of ${r.label}`}
                className="rounded-md p-0.5 text-indigo-500 hover:bg-indigo-500/15 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {itemsOpen ? <ChevronDown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            )}
            <span className="truncate" dir="auto" title={r.label}>
              {r.label}
            </span>
            {otherPeriodMonths && (
              <span
                title={formatActiveOtherPeriodTooltip(otherPeriodMonths)}
                className="shrink-0 cursor-help rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300"
              >
                {ACTIVE_OTHER_PERIOD_LABEL}
              </span>
            )}
            {isItem && r.brand && (
              <span className="shrink-0 truncate rounded bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300" dir="auto">
                {r.brand}
              </span>
            )}
            {kind === 'chain' && (
              <span className="shrink-0 rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/25 dark:text-violet-300">
                Chain
              </span>
            )}
            {kind === 'row' && r.children && r.children.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(r.id + CHAINS_SUFFIX);
                }}
                aria-expanded={chainsOpen}
                title={`${chainsOpen ? 'Hide' : 'Show'} chain breakdown`}
                className={`ml-1 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-all ${
                  chainsOpen
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                    : 'bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30 hover:bg-violet-500/25 dark:bg-violet-500/20 dark:text-violet-300'
                }`}
              >
                <Network className="h-3 w-3" />
                {r.children.length} chains
              </button>
            )}
          </div>
          {!isItem && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFilter(r);
              }}
              title="Filter the whole dashboard by this row"
              aria-label={`Filter dashboard by ${r.label}`}
              className="rounded-md p-1 text-indigo-400 opacity-0 transition-opacity hover:bg-indigo-500/15 hover:text-indigo-600 focus:opacity-100 group-hover:opacity-100 dark:hover:text-indigo-300"
            >
              <Filter className="h-3 w-3" />
            </button>
          )}
        </div>
      </td>

      {level === 'brick' && (
        <td className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300" dir="auto">
          {depth === 0 && (
            <div className="flex items-center truncate">
              <span className="truncate">{r.territory}</span>
              <OthersBadge others={r.territoryOthers} fieldName="Territory" />
            </div>
          )}
        </td>
      )}
      {level === 'customer' && (
        <>
          <td className="px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300" dir="auto">
            {depth === 0 && (
              <div className="flex items-center truncate">
                <span className="truncate">{r.brick}</span>
                <OthersBadge others={r.brickOthers} fieldName="Brick" />
              </div>
            )}
          </td>
          <td className="px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300" dir="auto">
            {depth === 0 && (
              <div className="flex items-center truncate">
                <span className="truncate rounded-md bg-purple-500/10 px-1.5 py-0.5 text-[11px] font-medium text-purple-800 dark:bg-purple-500/20 dark:text-purple-200">{r.subType}</span>
                <OthersBadge others={r.subTypeOthers} fieldName="SubType" />
              </div>
            )}
          </td>
        </>
      )}

      <td className="px-3 py-1.5 text-right font-medium tabular-nums text-slate-600 dark:text-slate-300">{fmtMetric(d.py, metric, false)}</td>
      <td className="bg-indigo-500/[0.03] px-3 py-1.5 text-right font-bold tabular-nums text-indigo-950 dark:bg-cyan-500/[0.04] dark:text-cyan-100">
        {fmtMetric(d.cy, metric, false)}
      </td>
      <td className={`px-3 py-1.5 text-right font-bold tabular-nums ${tone}`}>{fmtSigned(d.delta, metric, false)}</td>
      <td className="px-3 py-1.5">
        <div className="flex flex-col items-end gap-1">
          {d.growth.kind === 'new' ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-500/30 dark:bg-amber-500/25 dark:text-amber-300">
              <Sparkles className="h-3 w-3" />
              New
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                isUp
                  ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : isDown
                    ? 'bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'bg-slate-500/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              {isUp ? '▲' : isDown ? '▼' : ''}
              {fmtGrowth(d.growth)}
            </span>
          )}
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
            <div
              style={{ width: `${barWidth}%` }}
              className={`h-full rounded-full ${
                isUp
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : isDown
                    ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                    : 'bg-slate-400'
              }`}
            />
          </div>
        </div>
      </td>
      <td className="px-3 py-1.5">
        <div className="flex flex-col items-end gap-1">
          <span className={`text-[11px] font-bold tabular-nums ${tone}`}>
            {fmtPp(contribPp)}
          </span>
          <div className="relative h-1.5 w-20 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
            <div className="absolute inset-y-0 left-1/2 w-px bg-slate-400/60 dark:bg-slate-600" />
            {contribHalfWidth > 0 && (
              <div
                style={
                  d.delta >= 0
                    ? { left: '50%', width: `${contribHalfWidth}%` }
                    : { right: '50%', width: `${contribHalfWidth}%` }
                }
                className={`absolute inset-y-0 rounded-full ${
                  d.delta >= 0
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                    : 'bg-gradient-to-l from-rose-500 to-orange-500'
                }`}
              />
            )}
          </div>
        </div>
      </td>
      {showReturns && (
        <td className="px-3 py-1.5 text-right tabular-nums">
          {(() => {
            const retPct = returnsRateForMetric(r.sums, r.gross, metric, 'cy');
            const flagged = isRowReturnsFlagged(r.sums, r.gross, metric, portfolioReturnsRatePct);
            return (
              <div className="inline-flex items-center justify-end gap-1.5">
                {flagged && (
                  <span
                    title="Elevated returns: row returns rate exceeds 1.5× portfolio rate with CY Gross ≥ 10,000 EGP"
                    aria-label="Elevated returns warning"
                    className="h-2 w-2 shrink-0 rounded-full bg-rose-500 ring-2 ring-rose-500/35"
                  />
                )}
                <span
                  className={
                    flagged
                      ? 'font-bold text-rose-600 dark:text-rose-400'
                      : 'font-medium text-slate-600 dark:text-slate-300'
                  }
                >
                  {retPct !== null ? fmtPct(retPct / 100) : '–'}
                </span>
              </div>
            );
          })()}
        </td>
      )}
    </tr>
  );
});
