/**
 * Pure domain helpers for the interactive Sales Map:
 * - Brick reconciliation (`mapped + unmapped === Report KPIs`)
 * - Square-root proportional bubble scaling (area ∝ value) & size legend stops
 * - Color-blind-safe YoY & CY visual encodings (with outline + glyph badges for New / Lost / Neg)
 * - Exact cluster metrics (sum CY & sum PY, then compute YoY % — never average percentages)
 * - Screen-pixel click-to-spiderfy geometry for overlapping bricks
 * - Brand rollup (from Item breakdown) and UTF-8 CSV export
 */
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { GroupRow } from './aggregate';
import { BrickGeo, BricksCatalog, buildBrickLookup, coordKeyOf, normalizeBrickKey } from './bricks';
import { GROWTH_BAND } from './config';
import { fmtCompact, fmtGrowth, fmtMetric, fmtSigned, round0 } from './format';
import {
  Growth,
  GrowthStatus,
  Metric,
  MetricCells,
  Sums,
  addSums,
  emptySums,
  growth,
  metricCells,
  metricPair,
} from './metrics';

export type MapMode = 'yoy' | 'cy';
export type YoySegment = 'new' | 'lost' | 'growing' | 'declining' | 'stable';

export const MIN_BUBBLE_RADIUS = 5;
export const MAX_BUBBLE_RADIUS = 28;

export const LABEL_ZOOM_STOPS = [9, 10, 11, 12, 13, 14] as const;
export const BUBBLE_ZOOM_START = 8.5;
export const BUBBLE_ZOOM_MID = 11;
export const BUBBLE_ZOOM_END = 14;
export const BUBBLE_RADIUS_MID_MIN = 15;
export const BUBBLE_RADIUS_MID_MAX = 39;
export const BUBBLE_RADIUS_END_MIN = 23.5;
export const BUBBLE_RADIUS_END_MAX = 50;
export const BUBBLE_MID_SLOPE =
  (BUBBLE_RADIUS_MID_MAX - BUBBLE_RADIUS_MID_MIN) / (MAX_BUBBLE_RADIUS - MIN_BUBBLE_RADIUS);
export const BUBBLE_MID_OFFSET = BUBBLE_RADIUS_MID_MIN - MIN_BUBBLE_RADIUS * BUBBLE_MID_SLOPE;
export const BUBBLE_END_SLOPE =
  (BUBBLE_RADIUS_END_MAX - BUBBLE_RADIUS_END_MIN) / (MAX_BUBBLE_RADIUS - MIN_BUBBLE_RADIUS);
export const BUBBLE_END_OFFSET = BUBBLE_RADIUS_END_MIN - MIN_BUBBLE_RADIUS * BUBBLE_END_SLOPE;
export const BUBBLE_LABEL_FONT_SIZE = 10;
export const SPIDER_PIN_RADIUS = 22;

export const CY_POS_RAMP = ['#38bdf8', '#0284c7', '#2563eb', '#4338ca', '#312e81'] as const;

export interface MappedBrickPoint {
  key: string;
  row: GroupRow;
  geo: BrickGeo;
  py: number;
  cy: number;
  delta: number;
  growth: Growth;
  status: GrowthStatus;
  yoySegment: YoySegment;
}

export interface GeoFilter {
  regions?: string[];
  govs?: string[];
  territories?: string[];
}

export function getVisibleBricksKey(points: readonly Pick<MappedBrickPoint, 'key'>[]): string {
  if (points.length === 0) return '';
  return points
    .map((p) => p.key)
    .sort()
    .join('\0');
}

export function computeMapFitPadding(
  viewportWidth: number,
  panelOpen: boolean,
): { top: number; bottom: number; left: number; right: number } {
  if (viewportWidth < 640) {
    return { top: 44, bottom: panelOpen ? 110 : 72, left: 28, right: 28 };
  }
  return { top: 44, bottom: 48, left: 44, right: panelOpen ? 372 : 44 };
}

export interface ReconciledMapData {
  allMapped: MappedBrickPoint[];
  mapped: MappedBrickPoint[];
  unmapped: GroupRow[];
  allMappedSums: Sums;
  mappedSums: Sums;
  unmappedSums: Sums;
  /** Always equals `allMappedSums + unmappedSums` (must reconcile to `result.totals`). */
  reconciledTotalSums: Sums;
  geoFilterActive: boolean;
}

export function classifyYoySegment(py: number, cy: number): YoySegment {
  const g = growth(py, cy);
  if (g.kind === 'new') return 'new';
  if (g.kind === 'lost') return 'lost';
  if (g.kind === 'none') return 'stable';
  if (g.value > GROWTH_BAND) return 'growing';
  if (g.value < -GROWTH_BAND) return 'declining';
  return 'stable';
}

export function reconcileBricks(
  brickRows: GroupRow[],
  catalog: BricksCatalog,
  metric: Metric,
  geoFilter?: GeoFilter,
): ReconciledMapData {
  const lookup = buildBrickLookup(catalog);
  const allMapped: MappedBrickPoint[] = [];
  const unmapped: GroupRow[] = [];
  const allMappedSums = emptySums();
  const unmappedSums = emptySums();

  for (const row of brickRows) {
    const key = normalizeBrickKey(row.value);
    const geo = key ? lookup.get(key) : undefined;
    if (geo) {
      const cells = metricCells(row.sums, metric);
      allMapped.push({
        key,
        row,
        geo,
        py: cells.py,
        cy: cells.cy,
        delta: cells.delta,
        growth: cells.growth,
        status: cells.status,
        yoySegment: classifyYoySegment(cells.py, cells.cy),
      });
      addSums(allMappedSums, row.sums);
    } else {
      unmapped.push(row);
      addSums(unmappedSums, row.sums);
    }
  }

  const reconciledTotalSums = addSums(addSums(emptySums(), allMappedSums), unmappedSums);

  const regionSet =
    geoFilter?.regions && geoFilter.regions.length > 0 ? new Set(geoFilter.regions) : null;
  const govSet =
    geoFilter?.govs && geoFilter.govs.length > 0 ? new Set(geoFilter.govs) : null;
  const territorySet =
    geoFilter?.territories && geoFilter.territories.length > 0
      ? new Set(geoFilter.territories)
      : null;
  const geoFilterActive = Boolean(regionSet || govSet || territorySet);

  const mapped = geoFilterActive
    ? allMapped.filter(
        (p) =>
          (!regionSet || regionSet.has(p.geo.region)) &&
          (!govSet || govSet.has(p.geo.gov)) &&
          (!territorySet || territorySet.has(p.geo.territory)),
      )
    : allMapped;

  const mappedSums = geoFilterActive ? emptySums() : { ...allMappedSums };
  if (geoFilterActive) {
    for (const p of mapped) addSums(mappedSums, p.row.sums);
  }

  return {
    allMapped,
    mapped,
    unmapped,
    allMappedSums,
    mappedSums,
    unmappedSums,
    reconciledTotalSums,
    geoFilterActive,
  };
}

/**
 * Square-root radius scaling so circle AREA (πr²) is proportional to magnitude.
 */
export function computeSqrtRadius(
  absVal: number,
  maxAbs: number,
  minR: number = MIN_BUBBLE_RADIUS,
  maxR: number = MAX_BUBBLE_RADIUS,
): number {
  if (!Number.isFinite(absVal) || !Number.isFinite(maxAbs) || maxAbs <= 0 || absVal <= 0) {
    return minR;
  }
  const ratio = Math.min(1, absVal / maxAbs);
  return minR + (maxR - minR) * Math.sqrt(ratio);
}

function roundNiceValue(n: number): number {
  if (n <= 0 || !Number.isFinite(n)) return 0;
  const exp = Math.floor(Math.log10(n));
  const base = Math.pow(10, exp);
  const f = n / base;
  const niceF = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return niceF * base;
}

/** Three reference circles for the proportional size legend. */
export function computeSizeLegendStops(
  maxAbs: number,
  minR: number = MIN_BUBBLE_RADIUS,
  maxR: number = MAX_BUBBLE_RADIUS,
): { value: number; radius: number }[] {
  if (!Number.isFinite(maxAbs) || maxAbs <= 0) return [];
  const rawStops = [maxAbs * 0.08, maxAbs * 0.35, maxAbs];
  const stops = rawStops.map((val, idx) => {
    const v = idx === rawStops.length - 1 ? maxAbs : Math.min(maxAbs, roundNiceValue(val));
    return {
      value: v,
      radius: computeSqrtRadius(v, maxAbs, minR, maxR),
    };
  });
  // Deduplicate if dataset range is very tiny
  const deduped: { value: number; radius: number }[] = [];
  for (const s of stops) {
    if (s.value > 0 && (deduped.length === 0 || s.value > deduped[deduped.length - 1].value * 1.05)) {
      deduped.push(s);
    }
  }
  return deduped;
}

export interface BubbleVisual {
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  badge: string;
  badgeColor: string;
}

export function getBubbleVisual(
  point: Pick<MappedBrickPoint, 'cy' | 'py' | 'yoySegment'>,
  mode: MapMode,
  maxPosCy: number,
  isDark: boolean,
): BubbleVisual {
  if (mode === 'cy') {
    if (point.cy > 0) {
      const t = maxPosCy > 0 ? Math.sqrt(Math.min(1, point.cy / maxPosCy)) : 0.5;
      const idx = Math.min(CY_POS_RAMP.length - 1, Math.floor(t * CY_POS_RAMP.length));
      return {
        fillColor: CY_POS_RAMP[idx],
        fillOpacity: 0.85,
        strokeColor: isDark ? '#0f172a' : '#ffffff',
        strokeWidth: 1.5,
        badge: '',
        badgeColor: '#ffffff',
      };
    }
    if (point.cy < 0) {
      return {
        fillColor: '#ef4444',
        fillOpacity: 0.9,
        strokeColor: '#991b1b',
        strokeWidth: 2.5,
        badge: '−',
        badgeColor: '#ffffff',
      };
    }
    return {
      fillColor: '#94a3b8',
      fillOpacity: 0.8,
      strokeColor: '#475569',
      strokeWidth: 1.5,
      badge: '',
      badgeColor: '#ffffff',
    };
  }

  // YoY Growth mode: Emerald/Rose/Slate with distinct outline & glyph badges for New and Lost
  switch (point.yoySegment) {
    case 'new':
      return {
        fillColor: '#10b981',
        fillOpacity: 0.92,
        strokeColor: '#f59e0b',
        strokeWidth: 3,
        badge: '+',
        badgeColor: '#ffffff',
      };
    case 'lost':
      return {
        fillColor: isDark ? '#4c0519' : '#fff1f2',
        fillOpacity: 0.95,
        strokeColor: '#e11d48',
        strokeWidth: 3,
        badge: '×',
        badgeColor: isDark ? '#fda4af' : '#be123c',
      };
    case 'growing':
      return {
        fillColor: '#059669',
        fillOpacity: 0.86,
        strokeColor: isDark ? '#0f172a' : '#ffffff',
        strokeWidth: 1.5,
        badge: '',
        badgeColor: '#ffffff',
      };
    case 'declining':
      return {
        fillColor: '#e11d48',
        fillOpacity: 0.86,
        strokeColor: isDark ? '#0f172a' : '#ffffff',
        strokeWidth: 1.5,
        badge: '',
        badgeColor: '#ffffff',
      };
    default:
      return {
        fillColor: '#64748b',
        fillOpacity: 0.82,
        strokeColor: isDark ? '#0f172a' : '#ffffff',
        strokeWidth: 1.5,
        badge: '',
        badgeColor: '#ffffff',
      };
  }
}

export interface ClusterMetrics {
  py: number;
  cy: number;
  delta: number;
  growth: Growth;
}

/**
 * Exact cluster YoY computation: sums CY and PY first, then computes YoY %.
 * Never averages individual brick percentages.
 */
export function computeClusterMetrics(sumPy: number, sumCy: number): ClusterMetrics {
  return {
    py: sumPy,
    cy: sumCy,
    delta: sumCy - sumPy,
    growth: growth(sumPy, sumCy),
  };
}

export function computeZoomedBubbleRadius(baseRadius: number, zoom: number): number {
  if (zoom <= BUBBLE_ZOOM_START) return baseRadius;
  const midR = BUBBLE_MID_OFFSET + BUBBLE_MID_SLOPE * baseRadius;
  if (zoom <= BUBBLE_ZOOM_MID) {
    const t = (zoom - BUBBLE_ZOOM_START) / (BUBBLE_ZOOM_MID - BUBBLE_ZOOM_START);
    return baseRadius + (midR - baseRadius) * t;
  }
  const endR = BUBBLE_END_OFFSET + BUBBLE_END_SLOPE * baseRadius;
  if (zoom >= BUBBLE_ZOOM_END) return endR;
  const t = (zoom - BUBBLE_ZOOM_MID) / (BUBBLE_ZOOM_END - BUBBLE_ZOOM_MID);
  return midR + (endR - midR) * t;
}

export function requiredBubbleLabelRadius(
  label: string,
  fontSize: number = BUBBLE_LABEL_FONT_SIZE,
): number {
  if (!label) return Infinity;
  const halfW = (label.length * 0.62 * fontSize) / 2 + 3.5;
  const halfH = fontSize * 0.55;
  return Math.hypot(halfW, halfH);
}

export function computeLabelMinZoom(baseRadius: number, label: string): number {
  if (!label) return 99;
  const req = requiredBubbleLabelRadius(label);
  for (const z of LABEL_ZOOM_STOPS) {
    if (computeZoomedBubbleRadius(baseRadius, z) >= req) return z;
  }
  return 99;
}

export function formatBubbleInsideLabel(
  point: Pick<MappedBrickPoint, 'cy' | 'growth'>,
  mode: MapMode,
): string {
  if (mode === 'yoy') {
    switch (point.growth.kind) {
      case 'new':
        return 'New';
      case 'lost':
        return '−100%';
      case 'none':
        return '';
      default: {
        const pct = round0(point.growth.value * 100);
        if (Math.abs(pct) >= 1000) {
          const sign = pct > 0 ? '+' : '−';
          return `${sign}${fmtCompact(Math.abs(pct))}%`;
        }
        return fmtGrowth(point.growth);
      }
    }
  }
  if (Math.abs(point.cy) < 1e-9 || Object.is(point.cy, -0)) return '0';
  if (point.cy < 0) return `−${fmtCompact(Math.abs(point.cy))}`;
  return fmtCompact(point.cy);
}

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatBubbleHoverHtml(
  props: { name?: unknown; cy?: unknown; py?: unknown; coLocated?: unknown },
  mode: MapMode,
  metric: Metric,
): string {
  const name = String(props.name ?? '');
  const cy = Number(props.cy ?? 0);
  const py = Number(props.py ?? 0);
  const delta = cy - py;
  const cm = computeClusterMetrics(py, cy);
  const coLoc = Boolean(props.coLocated) ? ' <span style="opacity:.75">(approx.)</span>' : '';
  const cyText =
    metric === 'value' ? fmtMetric(cy, 'value', true) : `${fmtMetric(cy, 'units', false)} units`;
  if (mode === 'yoy') {
    return `<strong>${escapeHtml(name)}</strong>${coLoc}<br/>YoY: <strong>${escapeHtml(
      fmtGrowth(cm.growth),
    )}</strong> (${escapeHtml(fmtSigned(delta, metric, false))})<br/>CY: <strong>${escapeHtml(
      cyText,
    )}</strong>`;
  }
  return `<strong>${escapeHtml(name)}</strong>${coLoc}<br/>CY: <strong>${escapeHtml(
    cyText,
  )}</strong> · YoY ${escapeHtml(fmtGrowth(cm.growth))}`;
}

export interface MapBubbleProperties {
  key: string;
  name: string;
  value: string;
  territory: string;
  region: string;
  gov: string;
  coLocated: boolean;
  coordKey: string;
  cy: number;
  py: number;
  delta: number;
  cyV: number;
  pyV: number;
  cyQ: number;
  pyQ: number;
  sizeMetric: number;
  radius: number;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  badge: string;
  badgeColor: string;
  label: string;
  labelColor: string;
  labelHaloColor: string;
  labelMinZoom: number;
  yoySegment: YoySegment;
  sortKey: number;
}

export interface MapHeatProperties {
  weight: number;
}

export interface MapFeatureCollections {
  bubbleFC: FeatureCollection<Point, MapBubbleProperties>;
  heatFC: FeatureCollection<Point, MapHeatProperties>;
  maxSizeMetric: number;
  maxPosCy: number;
}

export function buildMapFeatureCollections(
  points: MappedBrickPoint[],
  mode: MapMode,
  isDark: boolean,
): MapFeatureCollections {
  let maxSizeMetric = 0;
  let maxPosCy = 0;
  let maxAbsDelta = 0;

  for (const p of points) {
    if (p.cy > maxPosCy) maxPosCy = p.cy;
    const absDelta = Math.abs(p.delta);
    if (absDelta > maxAbsDelta) maxAbsDelta = absDelta;
    const sizeVal = mode === 'yoy' ? absDelta : Math.abs(p.cy);
    if (sizeVal > maxSizeMetric) maxSizeMetric = sizeVal;
  }

  const bubbleFeatures: Feature<Point, MapBubbleProperties>[] = [];
  const heatFeatures: Feature<Point, MapHeatProperties>[] = [];

  for (const p of points) {
    const sizeMetric = mode === 'yoy' ? Math.abs(p.delta) : Math.abs(p.cy);
    const radius = computeSqrtRadius(sizeMetric, maxSizeMetric);
    const visual = getBubbleVisual(p, mode, maxPosCy, isDark);
    const label = formatBubbleInsideLabel(p, mode);
    const labelColor = visual.badgeColor;
    const labelHaloColor =
      labelColor === '#ffffff'
        ? 'rgba(15, 23, 42, 0.45)'
        : isDark
          ? 'rgba(76, 5, 25, 0.85)'
          : 'rgba(255, 241, 242, 0.85)';
    const labelMinZoom = computeLabelMinZoom(radius, label);

    bubbleFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [p.geo.lon, p.geo.lat],
      },
      properties: {
        key: p.key,
        name: p.geo.name,
        value: p.row.value,
        territory: p.geo.territory,
        region: p.geo.region,
        gov: p.geo.gov,
        coLocated: Boolean(p.geo.coLocated),
        coordKey: coordKeyOf(p.geo.lat, p.geo.lon),
        cy: p.cy,
        py: p.py,
        delta: p.delta,
        cyV: p.row.sums.cyV,
        pyV: p.row.sums.pyV,
        cyQ: p.row.sums.cyQ,
        pyQ: p.row.sums.pyQ,
        sizeMetric,
        radius,
        fillColor: visual.fillColor,
        fillOpacity: visual.fillOpacity,
        strokeColor: visual.strokeColor,
        strokeWidth: visual.strokeWidth,
        badge: visual.badge,
        badgeColor: visual.badgeColor,
        label,
        labelColor,
        labelHaloColor,
        labelMinZoom,
        yoySegment: p.yoySegment,
        sortKey: -sizeMetric,
      },
    });

    if (mode === 'cy') {
      if (p.cy > 0 && maxPosCy > 0) {
        heatFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.geo.lon, p.geo.lat] },
          properties: { weight: Math.max(0.15, Math.sqrt(p.cy / maxPosCy)) },
        });
      }
    } else if (maxAbsDelta > 0 && Math.abs(p.delta) > 0) {
      heatFeatures.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.geo.lon, p.geo.lat] },
        properties: { weight: Math.max(0.15, Math.sqrt(Math.abs(p.delta) / maxAbsDelta)) },
      });
    }
  }

  return {
    bubbleFC: { type: 'FeatureCollection', features: bubbleFeatures },
    heatFC: { type: 'FeatureCollection', features: heatFeatures },
    maxSizeMetric,
    maxPosCy,
  };
}

/**
 * Evenly spaced screen-pixel offsets for click-to-spiderfy on overlapping pins.
 */
export function computeSpiderfyOffsets(
  count: number,
  radiusPx?: number,
): { dx: number; dy: number }[] {
  if (count <= 0) return [];
  if (count === 1) return [{ dx: 0, dy: 0 }];
  const r =
    radiusPx ??
    (count === 2
      ? 44
      : Math.max(44, Math.ceil((SPIDER_PIN_RADIUS + 4) / Math.sin(Math.PI / count))));
  const out: { dx: number; dy: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    out.push({
      dx: r * Math.cos(angle),
      dy: r * Math.sin(angle),
    });
  }
  return out;
}

export interface BrandRollupRow {
  brand: string;
  sums: Sums;
  cells: MetricCells;
}

export function groupItemsByBrand(
  itemRows: readonly GroupRow[],
  metric: Metric,
  mode: MapMode,
): BrandRollupRow[] {
  const byBrand = new Map<string, Sums>();
  for (const r of itemRows) {
    const brand = r.brand?.trim() || 'Unknown';
    let s = byBrand.get(brand);
    if (!s) {
      s = emptySums();
      byBrand.set(brand, s);
    }
    addSums(s, r.sums);
  }
  const rows: BrandRollupRow[] = [];
  for (const [brand, sums] of byBrand.entries()) {
    rows.push({
      brand,
      sums,
      cells: metricCells(sums, metric),
    });
  }
  rows.sort((a, b) =>
    mode === 'yoy'
      ? Math.abs(b.cells.delta) - Math.abs(a.cells.delta)
      : Math.abs(b.cells.cy) - Math.abs(a.cells.cy),
  );
  return rows;
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function buildFilteredBricksCsv(
  points: readonly MappedBrickPoint[],
  mode: MapMode,
  metric: Metric,
): string {
  const header = [
    'Brick',
    'Territory',
    'Governorate',
    'Region',
    'Latitude',
    'Longitude',
    'Approximate Location',
    'PY Value',
    'CY Value',
    'YoY Delta Value',
    'YoY % Value',
    'PY Units',
    'CY Units',
    'YoY Delta Units',
    'YoY % Units',
  ];

  const sorted = [...points].sort((a, b) => {
    const pa = metricPair(a.row.sums, metric);
    const pb = metricPair(b.row.sums, metric);
    return mode === 'yoy' ? (pb.cy - pb.py) - (pa.cy - pa.py) : pb.cy - pa.cy;
  });

  const lines = [header.map(csvCell).join(',')];
  for (const p of sorted) {
    const valCells = metricCells(p.row.sums, 'value');
    const unitCells = metricCells(p.row.sums, 'units');
    lines.push(
      [
        p.geo.name,
        p.geo.territory,
        p.geo.gov,
        p.geo.region,
        p.geo.lat,
        p.geo.lon,
        p.geo.coLocated ? 'Yes (shared pin)' : 'No',
        Number(valCells.py.toFixed(2)),
        Number(valCells.cy.toFixed(2)),
        Number(valCells.delta.toFixed(2)),
        fmtGrowth(valCells.growth),
        Number(unitCells.py.toFixed(2)),
        Number(unitCells.cy.toFixed(2)),
        Number(unitCells.delta.toFixed(2)),
        fmtGrowth(unitCells.growth),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}
