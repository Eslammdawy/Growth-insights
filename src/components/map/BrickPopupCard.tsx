import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, MapPin, X } from 'lucide-react';
import { GroupRow } from '../../lib/aggregate';
import { fmtGrowth, fmtMetric, fmtSigned } from '../../lib/format';
import { MapMode, MappedBrickPoint, groupItemsByBrand } from '../../lib/mapData';
import { Metric, metricCells } from '../../lib/metrics';
import { ItemsEntry } from '../../store/useDashboardStore';

interface BrickPopupCardProps {
  point: MappedBrickPoint;
  mode: MapMode;
  metric: Metric;
  itemsEntry: ItemsEntry | undefined;
  onRequestItems: () => void;
  onClose: () => void;
  reportUrl: string;
}

type PopupTab = 'brands' | 'items';

export const BrickPopupCard: React.FC<BrickPopupCardProps> = ({
  point,
  mode,
  metric,
  itemsEntry,
  onRequestItems,
  onClose,
  reportUrl,
}) => {
  const [tab, setTab] = useState<PopupTab>('brands');

  useEffect(() => {
    setTab('brands');
  }, [point.key]);

  useEffect(() => {
    if (!itemsEntry) onRequestItems();
  }, [itemsEntry, onRequestItems]);

  const companionMetric: Metric = metric === 'value' ? 'units' : 'value';
  const mainCells = useMemo(() => metricCells(point.row.sums, metric), [point.row.sums, metric]);
  const compCells = useMemo(
    () => metricCells(point.row.sums, companionMetric),
    [point.row.sums, companionMetric],
  );

  const itemRows: GroupRow[] | null = Array.isArray(itemsEntry) ? itemsEntry : null;

  const brandRows = useMemo(
    () => (itemRows ? groupItemsByBrand(itemRows, metric, mode) : []),
    [itemRows, metric, mode],
  );

  const sortedItems = useMemo(() => {
    if (!itemRows) return [];
    return itemRows
      .map((r) => ({ row: r, cells: metricCells(r.sums, metric) }))
      .sort((a, b) =>
        mode === 'yoy'
          ? Math.abs(b.cells.delta) - Math.abs(a.cells.delta)
          : Math.abs(b.cells.cy) - Math.abs(a.cells.cy),
      );
  }, [itemRows, metric, mode]);

  const activeList = tab === 'brands' ? brandRows : sortedItems;
  const topList = activeList.slice(0, 5);
  const moreCount = Math.max(0, activeList.length - topList.length);
  const maxBar = useMemo(() => {
    let m = 0;
    for (const entry of topList) {
      const val = mode === 'yoy' ? Math.abs(entry.cells.delta) : Math.abs(entry.cells.cy);
      if (val > m) m = val;
    }
    return m || 1;
  }, [topList, mode]);

  const subText = [point.geo.territory, point.geo.gov, point.geo.region].filter(Boolean).join(' · ');

  const deltaTone =
    mainCells.delta > 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : mainCells.delta < 0
        ? 'text-rose-700 dark:text-rose-400'
        : 'text-slate-600 dark:text-slate-300';

  const growthBg =
    mainCells.status === 'growing' || mainCells.status === 'new'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/70 dark:text-emerald-300'
      : mainCells.status === 'declining' || mainCells.status === 'lost'
        ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800/70 dark:text-rose-300'
        : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-200';

  return (
    <div className="w-[292px] max-w-[calc(100vw-32px)] overflow-hidden rounded-xl bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 px-3 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <div className="truncate text-sm font-bold leading-tight">{point.geo.name}</div>
          <div className="mt-0.5 truncate text-[10.5px] text-slate-500 dark:text-slate-400">
            {subText || 'Egypt'}
          </div>
          {point.geo.coLocated && (
            <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-600/50 dark:bg-amber-950/60 dark:text-amber-200">
              <MapPin className="h-2.5 w-2.5" />
              <span>Approx. location (shared pin{point.geo.coordGroupSize ? ` ×${point.geo.coordGroupSize}` : ''})</span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close popup"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* KPIs */}
      <div className="px-3 pt-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              CY {metric === 'units' ? 'Units' : 'Value'}
            </div>
            <div
              className={`mt-0.5 truncate text-xs font-bold tabular-nums ${
                mainCells.cy < 0 ? 'text-rose-600 dark:text-rose-400' : ''
              }`}
            >
              {fmtMetric(mainCells.cy, metric, metric === 'value')}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              PY {metric === 'units' ? 'Units' : 'Value'}
            </div>
            <div className="mt-0.5 truncate text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
              {fmtMetric(mainCells.py, metric, metric === 'value')}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              YoY Δ
            </div>
            <div className={`mt-0.5 truncate text-xs font-bold tabular-nums ${deltaTone}`}>
              {fmtSigned(mainCells.delta, metric, metric === 'value')}
            </div>
          </div>
          <div className={`rounded-lg border px-2 py-1.5 ${growthBg}`}>
            <div className="text-[9px] font-bold uppercase tracking-wider opacity-80">YoY %</div>
            <div className="mt-0.5 text-xs font-extrabold tabular-nums">
              {fmtGrowth(mainCells.growth)}
            </div>
          </div>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
          <span>
            {companionMetric === 'units' ? 'Units' : 'Value'}:{' '}
            <strong className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
              {fmtMetric(compCells.cy, companionMetric, companionMetric === 'value')}
            </strong>
          </span>
          <span className="tabular-nums font-semibold">{fmtGrowth(compCells.growth)}</span>
        </div>
      </div>

      {/* Brands | Items tabs */}
      <div className="mt-2.5 border-t border-slate-200/80 px-3 pt-2 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('brands')}
              className={`rounded-md px-2.5 py-0.5 text-[10.5px] font-bold transition-colors ${
                tab === 'brands'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-cyan-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Brands
            </button>
            <button
              type="button"
              onClick={() => setTab('items')}
              className={`rounded-md px-2.5 py-0.5 text-[10.5px] font-bold transition-colors ${
                tab === 'items'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-cyan-300'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Items
            </button>
          </div>
          <span className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
            Top {Math.min(5, activeList.length)} by {mode === 'yoy' ? '|Δ|' : 'CY'}
          </span>
        </div>

        {itemsEntry === 'loading' || itemsEntry === undefined ? (
          <div className="flex items-center justify-center gap-2 py-5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
            <span>Loading breakdown…</span>
          </div>
        ) : itemsEntry === 'error' ? (
          <div className="py-4 text-center text-xs text-rose-600 dark:text-rose-400">
            Could not load breakdown.{' '}
            <button type="button" onClick={onRequestItems} className="font-bold underline">
              Retry
            </button>
          </div>
        ) : topList.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No {tab} in current filter.
          </div>
        ) : (
          <div className="space-y-2 pb-1">
            {topList.map((entry) => {
              const label =
                tab === 'brands'
                  ? (entry as (typeof brandRows)[number]).brand
                  : (entry as (typeof sortedItems)[number]).row.label;
              const barMetric = mode === 'yoy' ? Math.abs(entry.cells.delta) : Math.abs(entry.cells.cy);
              const pct = Math.min(100, (barMetric / maxBar) * 100);
              const isNeg = mode === 'yoy' ? entry.cells.delta < 0 : entry.cells.cy < 0;
              const barColor =
                mode === 'yoy'
                  ? isNeg
                    ? 'bg-rose-500'
                    : 'bg-emerald-500'
                  : isNeg
                    ? 'bg-rose-500'
                    : 'bg-blue-600';
              return (
                <div key={label}>
                  <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-200" title={label}>
                      {label}
                    </span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {mode === 'yoy'
                          ? fmtSigned(entry.cells.delta, metric, false)
                          : fmtMetric(entry.cells.cy, metric, false)}
                      </span>
                      <span
                        className={`ml-1 text-[10px] font-bold ${
                          entry.cells.delta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : entry.cells.delta < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {fmtGrowth(entry.cells.growth)}
                      </span>
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct.toFixed(1)}%` }} />
                  </div>
                </div>
              );
            })}
            {moreCount > 0 && (
              <div className="text-right text-[10px] text-slate-500 dark:text-slate-400">
                +{moreCount} more {tab}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Back to Growth Report */}
      <div className="border-t border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/50">
        <a
          href={reportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 transition-colors hover:bg-indigo-100 dark:border-indigo-700/60 dark:bg-indigo-950/60 dark:text-cyan-200 dark:hover:bg-indigo-900/60"
        >
          <span>Open in Growth Report</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
};
