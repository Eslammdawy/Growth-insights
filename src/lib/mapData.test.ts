import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AnalysisQuery, GroupRow, analyze, buildMeta } from './aggregate';
import { BricksCatalog, govOptionsForRegions, territoryOptionsForGeo } from './bricks';
import { appendCartoKeyIfNeeded, findFirstLabelLayerId, pickClusterTextFont } from './carto';
import { ALL_CHECKED, pruneCheckboxFilter, resolveCheckboxFilter } from './checkboxFilter';
import { datasetFromRows, decodeDataset } from './columnar';
import { TX_TYPES } from './config';
import {
  BUBBLE_ZOOM_END,
  BUBBLE_ZOOM_MID,
  BUBBLE_ZOOM_START,
  MAX_BUBBLE_RADIUS,
  MIN_BUBBLE_RADIUS,
  SPIDER_PIN_RADIUS,
  buildFilteredBricksCsv,
  buildMapFeatureCollections,
  classifyYoySegment,
  computeClusterMetrics,
  computeLabelMinZoom,
  computeMapFitPadding,
  computeSizeLegendStops,
  computeSpiderfyOffsets,
  computeSqrtRadius,
  computeZoomedBubbleRadius,
  formatBubbleHoverHtml,
  formatBubbleInsideLabel,
  getBubbleVisual,
  getVisibleBricksKey,
  groupItemsByBrand,
  reconcileBricks,
  requiredBubbleLabelRadius,
} from './mapData';
import { defaultSelection } from './periods';

const FIXTURE_BRICKS: BricksCatalog = {
  version: 1,
  generatedAt: '2026-12-22T00:00:00.000Z',
  sourceFile: 'fixture.xlsx',
  regions: ['Cairo', 'Alex'],
  governorates: ['Cairo', 'Alexandria'],
  regionGovs: { Cairo: ['Cairo'], Alex: ['Alexandria'] },
  bricks: [
    { key: 'nasr city', name: 'Nasr City', territory: 'East', region: 'Cairo', gov: 'Cairo', lat: 30.05, lon: 31.33 },
    { key: 'sidi beshr', name: 'Sidi Beshr', territory: 'Alex', region: 'Alex', gov: 'Alexandria', lat: 31.26, lon: 29.99, coLocated: true, coordGroupSize: 2 },
    { key: 'sidi beshr bahary', name: 'Sidi Beshr Bahary', territory: 'Alex', region: 'Alex', gov: 'Alexandria', lat: 31.26, lon: 29.99, coLocated: true, coordGroupSize: 2 },
  ],
};

function makeFixtureDataset() {
  return datasetFromRows([
    { Date: 202501, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Nasr City', Territory: 'East', Chain: '', CustomerID: 'C1', CustomerName: 'Ph1', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 10, Value: 1000 },
    { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Nasr City', Territory: 'East', Chain: '', CustomerID: 'C1', CustomerName: 'Ph1', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 15, Value: 1500 },
    { Date: 202501, Line: 'L1', Brand: 'B2', Item: 'I2', MainType: 'Chain', SubType: 'Chain', Brick: 'Sidi Beshr', Territory: 'Alex', Chain: 'Ezzaby', CustomerID: 'C2', CustomerName: 'Ph2', Distributor: 'Ezaby', TransactionType: 'Sales', Quantity: 20, Value: 2000 },
    { Date: 202601, Line: 'L1', Brand: 'B2', Item: 'I2', MainType: 'Chain', SubType: 'Chain', Brick: 'Sidi Beshr', Territory: 'Alex', Chain: 'Ezzaby', CustomerID: 'C2', CustomerName: 'Ph2', Distributor: 'Ezaby', TransactionType: 'Sales', Quantity: 5, Value: 500 },
    // Unmapped brick
    { Date: 202501, Line: 'L2', Brand: 'B3', Item: 'I3', MainType: 'Private', SubType: 'Private', Brick: 'Ghost Brick', Territory: 'Other', Chain: '', CustomerID: 'C3', CustomerName: 'Ph3', Distributor: 'PHARMAOVERSEAS', TransactionType: 'Sales', Quantity: 4, Value: 400 },
    { Date: 202601, Line: 'L2', Brand: 'B3', Item: 'I3', MainType: 'Private', SubType: 'Private', Brick: 'Ghost Brick', Territory: 'Other', Chain: '', CustomerID: 'C3', CustomerName: 'Ph3', Distributor: 'PHARMAOVERSEAS', TransactionType: 'Sales', Quantity: 6, Value: 600 },
    // Returns making CY negative on Sidi Beshr Bahary
    { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Sidi Beshr Bahary', Territory: 'Alex', Chain: '', CustomerID: 'C4', CustomerName: 'Ph4', Distributor: 'IBNSINA', TransactionType: 'Return Sales', Quantity: -2, Value: -200 },
  ]);
}

function expectTotalsMatch(
  actual: { pyQ: number; pyV: number; cyQ: number; cyV: number },
  expected: { pyQ: number; pyV: number; cyQ: number; cyV: number },
  label: string,
) {
  const tol = (e: number) => Math.max(1e-5, Math.abs(e) * 1e-8);
  expect(Math.abs(actual.pyQ - expected.pyQ), `${label} pyQ`).toBeLessThanOrEqual(tol(expected.pyQ));
  expect(Math.abs(actual.pyV - expected.pyV), `${label} pyV`).toBeLessThanOrEqual(tol(expected.pyV));
  expect(Math.abs(actual.cyQ - expected.cyQ), `${label} cyQ`).toBeLessThanOrEqual(tol(expected.cyQ));
  expect(Math.abs(actual.cyV - expected.cyV), `${label} cyV`).toBeLessThanOrEqual(tol(expected.cyV));
  expect(
    Math.abs((actual.cyV - actual.pyV) - (expected.cyV - expected.pyV)),
    `${label} deltaV`,
  ).toBeLessThanOrEqual(tol(expected.cyV - expected.pyV));
  expect(
    Math.abs((actual.cyQ - actual.pyQ) - (expected.cyQ - expected.pyQ)),
    `${label} deltaQ`,
  ).toBeLessThanOrEqual(tol(expected.cyQ - expected.pyQ));
}

describe('mapData reconciliation (mapped + unmapped === Report KPIs)', () => {
  const ds = makeFixtureDataset();
  const meta = buildMeta(ds);
  const baseQ = (over: Partial<AnalysisQuery> = {}): AnalysisQuery => ({
    period: defaultSelection(meta.availability),
    txTypes: [...TX_TYPES],
    line: null,
    lines: [],
    brands: [],
    items: [],
    mainTypes: [],
    subTypes: [],
    distributors: [],
    excludeDistributors: [],
    territories: [],
    drill: [],
    ...over,
  });

  const scenarios: { name: string; query: AnalysisQuery }[] = [
    { name: 'default (LFL on)', query: baseQ() },
    { name: 'full year (LFL off)', query: baseQ({ period: { ...defaultSelection(meta.availability), likeForLike: false } }) },
    { name: 'single line filter', query: baseQ({ line: 'L1', lines: ['L1'] }) },
    { name: 'exclude Ezaby', query: baseQ({ excludeDistributors: ['Ezaby'] }) },
    { name: 'exclude IBNSINA', query: baseQ({ excludeDistributors: ['IBNSINA'] }) },
    { name: 'include single distributor', query: baseQ({ distributors: ['PHARMAOVERSEAS'] }) },
    { name: 'SubType drill chip', query: baseQ({ drill: [{ field: 'SubType', value: 'Chain', label: 'Chain' }] }) },
  ];

  for (const s of scenarios) {
    it(`reconciles fixture scenario: ${s.name}`, () => {
      const res = analyze(ds, s.query);
      const rec = reconcileBricks(res.levels.brick, FIXTURE_BRICKS, 'value');
      expectTotalsMatch(rec.reconciledTotalSums, res.totals, s.name);
      const sumCheck = {
        pyQ: rec.allMappedSums.pyQ + rec.unmappedSums.pyQ,
        pyV: rec.allMappedSums.pyV + rec.unmappedSums.pyV,
        cyQ: rec.allMappedSums.cyQ + rec.unmappedSums.cyQ,
        cyV: rec.allMappedSums.cyV + rec.unmappedSums.cyV,
      };
      expectTotalsMatch(sumCheck, res.totals, `${s.name} mapped+unmapped`);
    });
  }

  // Real dataset reconciliation (runs automatically whenever sales.json.gz & bricks.json exist)
  const salesPath = resolve('public/data/sales.json.gz');
  const bricksPath = resolve('public/data/bricks.json');
  const hasRealData = existsSync(salesPath) && existsSync(bricksPath);

  it.skipIf(!hasRealData)(
    'reconciles real production sales.json.gz + bricks.json across filter & distributor-exclusion combos',
    () => {
      const raw = JSON.parse(gunzipSync(readFileSync(salesPath)).toString('utf8'));
      const realDs = decodeDataset(raw);
      const realMeta = buildMeta(realDs);
      const realCatalog = JSON.parse(readFileSync(bricksPath, 'utf8')) as BricksCatalog;
      const defPeriod = defaultSelection(realMeta.availability);
      const nonEzabyDist = realMeta.distributors.find((d) => !/ez+aby/i.test(d)) ?? realMeta.distributors[0];
      const firstLine = realMeta.lines[0];
      const firstTerr = realMeta.territories[0];

      const realScenarios: { name: string; query: AnalysisQuery }[] = [
        {
          name: 'real default (LFL on)',
          query: { period: defPeriod, txTypes: [...TX_TYPES], line: null, lines: [], brands: [], items: [], mainTypes: [], drill: [] },
        },
        {
          name: 'real full year (LFL off)',
          query: { period: { ...defPeriod, likeForLike: false }, txTypes: [...TX_TYPES], line: null, lines: [], brands: [], items: [], mainTypes: [], drill: [] },
        },
        {
          name: 'real exclude Ezaby',
          query: { period: defPeriod, txTypes: [...TX_TYPES], line: null, lines: [], brands: [], items: [], mainTypes: [], excludeDistributors: ['Ezaby'], drill: [] },
        },
        {
          name: `real exclude ${nonEzabyDist}`,
          query: { period: defPeriod, txTypes: [...TX_TYPES], line: null, lines: [], brands: [], items: [], mainTypes: [], excludeDistributors: [nonEzabyDist], drill: [] },
        },
        {
          name: `real include ${nonEzabyDist}`,
          query: { period: defPeriod, txTypes: [...TX_TYPES], line: null, lines: [], brands: [], items: [], mainTypes: [], distributors: [nonEzabyDist], drill: [] },
        },
        {
          name: `real Line=${firstLine} + Territory=${firstTerr}`,
          query: { period: defPeriod, txTypes: [...TX_TYPES], line: firstLine, lines: [firstLine], brands: [], items: [], mainTypes: [], drill: [{ field: 'Territory', value: firstTerr, label: firstTerr }] },
        },
      ];

      for (const s of realScenarios) {
        const res = analyze(realDs, s.query);
        const rec = reconcileBricks(res.levels.brick, realCatalog, 'value');
        expectTotalsMatch(rec.reconciledTotalSums, res.totals, s.name);
      }
    },
  );
});

describe('mapData scaling, colors, clusters & helpers', () => {
  it('uses square-root scaling so area is proportional to value', () => {
    const r0 = computeSqrtRadius(0, 100, 0, 20);
    const r25 = computeSqrtRadius(25, 100, 0, 20);
    const r100 = computeSqrtRadius(100, 100, 0, 20);
    expect(r0).toBe(0);
    expect(r25).toBeCloseTo(10, 6);
    expect(r100).toBeCloseTo(20, 6);
    // Area ratio of 100 vs 25 is exactly 4:1
    expect((r100 * r100) / (r25 * r25)).toBeCloseTo(4, 6);
  });

  it('produces ascending proportional legend stops', () => {
    const stops = computeSizeLegendStops(10000);
    expect(stops.length).toBeGreaterThanOrEqual(2);
    expect(stops[stops.length - 1].value).toBe(10000);
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i].radius).toBeGreaterThan(stops[i - 1].radius);
    }
  });

  it('computes weighted cluster YoY % from sums instead of averaging percentages', () => {
    // Brick A: 100 -> 200 (+100%), Brick B: 1000 -> 900 (-10%)
    // Naive average would be +45%; true weighted cluster YoY = (1100 - 1100) / 1100 = 0%
    const cm = computeClusterMetrics(100 + 1000, 200 + 900);
    expect(cm.delta).toBe(0);
    expect(cm.growth).toEqual({ kind: 'pct', value: 0 });

    expect(computeClusterMetrics(0, 500).growth).toEqual({ kind: 'new' });
    expect(computeClusterMetrics(500, 0).growth).toEqual({ kind: 'lost', value: -1 });
  });

  it('assigns distinct color-blind-safe badges for new, lost, and CY negative', () => {
    expect(classifyYoySegment(0, 100)).toBe('new');
    expect(classifyYoySegment(100, 0)).toBe('lost');
    expect(classifyYoySegment(100, 103)).toBe('stable');
    expect(classifyYoySegment(100, 120)).toBe('growing');
    expect(classifyYoySegment(100, 80)).toBe('declining');

    expect(getBubbleVisual({ py: 0, cy: 100, yoySegment: 'new' }, 'yoy', 100, false).badge).toBe('+');
    expect(getBubbleVisual({ py: 100, cy: 0, yoySegment: 'lost' }, 'yoy', 100, false).badge).toBe('×');
    expect(getBubbleVisual({ py: 100, cy: -50, yoySegment: 'declining' }, 'cy', 100, false).badge).toBe('−');
  });

  it('builds valid GeoJSON FeatureCollections for both YoY and CY modes', () => {
    const ds = makeFixtureDataset();
    const res = analyze(ds, {
      period: defaultSelection(buildMeta(ds).availability),
      txTypes: [...TX_TYPES],
      line: null,
      brands: [],
      items: [],
      mainTypes: [],
      drill: [],
    });
    const rec = reconcileBricks(res.levels.brick, FIXTURE_BRICKS, 'value');
    const yoy = buildMapFeatureCollections(rec.mapped, 'yoy', false);
    const cy = buildMapFeatureCollections(rec.mapped, 'cy', true);
    expect(yoy.bubbleFC.features.length).toBe(rec.mapped.length);
    expect(cy.bubbleFC.features.length).toBe(rec.mapped.length);
    expect(yoy.heatFC.features.length).toBeGreaterThan(0);
  });

  it('spreads overlapping pins evenly with computeSpiderfyOffsets', () => {
    const o2 = computeSpiderfyOffsets(2);
    expect(o2).toHaveLength(2);
    expect(Math.hypot(o2[0].dx - o2[1].dx, o2[0].dy - o2[1].dy)).toBeGreaterThan(40);
    const o3 = computeSpiderfyOffsets(3);
    expect(o3).toHaveLength(3);
    expect(Math.hypot(o3[0].dx, o3[0].dy)).toBeCloseTo(Math.hypot(o3[1].dx, o3[1].dy), 6);
  });

  it('groups item rows by brand and exports CSV with UTF-8 BOM', () => {
    const items: GroupRow[] = [
      { id: '1', field: 'Item', value: 'I1', label: 'Item 1', brand: 'Brand A', rowCount: 1, sums: { pyQ: 1, pyV: 100, cyQ: 2, cyV: 200 } },
      { id: '2', field: 'Item', value: 'I2', label: 'Item 2', brand: 'Brand A', rowCount: 1, sums: { pyQ: 1, pyV: 50, cyQ: 1, cyV: 50 } },
      { id: '3', field: 'Item', value: 'I3', label: 'Item 3', brand: 'Brand B', rowCount: 1, sums: { pyQ: 2, pyV: 300, cyQ: 1, cyV: 100 } },
    ];
    const brands = groupItemsByBrand(items, 'value', 'yoy');
    expect(brands[0].brand).toBe('Brand B'); // |delta| = 200 > 100
    expect(brands[1].sums.cyV).toBe(250);

    const ds = makeFixtureDataset();
    const res = analyze(ds, {
      period: defaultSelection(buildMeta(ds).availability),
      txTypes: [...TX_TYPES],
      line: null,
      brands: [],
      items: [],
      mainTypes: [],
      drill: [],
    });
    const rec = reconcileBricks(res.levels.brick, FIXTURE_BRICKS, 'value');
    const csv = buildFilteredBricksCsv(rec.mapped, 'yoy', 'value');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Approximate Location');
    expect(csv).toContain('Yes (shared pin)');
  });
});

describe('carto helpers (no hardcoded layer IDs, mandatory key)', () => {
  it('appends ?key= only to cartocdn.com URLs missing a key', () => {
    expect(appendCartoKeyIfNeeded('https://tiles-a.basemaps.cartocdn.com/vectortiles/tile.pbf', 'MYKEY')).toContain(
      'key=MYKEY',
    );
    expect(appendCartoKeyIfNeeded('https://basemaps.cartocdn.com/gl/positron-gl-style/style.json?key=EXISTING', 'NEW')).toContain(
      'key=EXISTING',
    );
    expect(appendCartoKeyIfNeeded('https://example.com/data.json', 'MYKEY')).toBe('https://example.com/data.json');
  });

  it('discovers first label symbol layer and font dynamically', () => {
    const layers = [
      { id: 'bg', type: 'background' },
      { id: 'roads', type: 'line' },
      { id: 'icon-only', type: 'symbol', layout: { 'icon-image': 'pin' } },
      { id: 'dynamic-place-name', type: 'symbol', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'] } },
    ];
    expect(findFirstLabelLayerId(layers)).toBe('dynamic-place-name');
    expect(pickClusterTextFont(layers)).toEqual(['Noto Sans Regular']);
    expect(findFirstLabelLayerId([{ id: 'bg', type: 'background' }])).toBeUndefined();
  });
});

describe('map auto-fit helpers', () => {
  it('builds a deterministic, order-independent key for the visible brick set', () => {
    expect(getVisibleBricksKey([])).toBe('');
    const a = getVisibleBricksKey([{ key: 'nasr city' }, { key: 'maadi' }]);
    const b = getVisibleBricksKey([{ key: 'maadi' }, { key: 'nasr city' }]);
    const c = getVisibleBricksKey([{ key: 'maadi' }, { key: 'zamalek' }]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('computes panel-aware fit padding for desktop and mobile viewports', () => {
    expect(computeMapFitPadding(1280, true)).toEqual({ top: 44, bottom: 48, left: 44, right: 372 });
    expect(computeMapFitPadding(1280, false)).toEqual({ top: 44, bottom: 48, left: 44, right: 44 });
    expect(computeMapFitPadding(390, true)).toEqual({ top: 44, bottom: 110, left: 28, right: 28 });
    expect(computeMapFitPadding(390, false)).toEqual({ top: 44, bottom: 72, left: 28, right: 28 });
  });
});

describe('cascading geography filters (Region -> Gov -> Territory)', () => {
  const GEO_CATALOG: BricksCatalog = {
    version: 1,
    generatedAt: '2026-12-24T00:00:00.000Z',
    sourceFile: 'geo-fixture.xlsx',
    regions: ['Cairo', 'Alex', 'unknown'],
    governorates: ['Alexandria', 'Cairo', 'Giza'],
    regionGovs: {
      Cairo: ['Cairo', 'Giza'],
      Alex: ['Alexandria'],
      unknown: ['Cairo'],
    },
    bricks: [
      { key: 'nasr city', name: 'Nasr City', territory: 'Cairo East 1', region: 'Cairo', gov: 'Cairo', lat: 30.05, lon: 31.33 },
      { key: 'faisal cairo', name: 'Faisal Cairo', territory: 'Faisal 1', region: 'Cairo', gov: 'Cairo', lat: 30.01, lon: 31.21 },
      { key: 'faisal giza', name: 'Faisal Giza', territory: 'Faisal 1', region: 'Cairo', gov: 'Giza', lat: 30.0, lon: 31.19 },
      { key: 'sidi beshr', name: 'Sidi Beshr', territory: 'East Alex 1', region: 'Alex', gov: 'Alexandria', lat: 31.26, lon: 29.99 },
      { key: 'unknown', name: 'Unknown', territory: 'unknown', region: 'unknown', gov: 'Cairo', lat: 30.04, lon: 31.25 },
    ],
  };

  it('derives gov and territory options narrowed by upstream Region and Gov', () => {
    expect(govOptionsForRegions(GEO_CATALOG)).toEqual(['Alexandria', 'Cairo', 'Giza']);
    expect(govOptionsForRegions(GEO_CATALOG, ['Cairo'])).toEqual(['Cairo', 'Giza']);
    expect(govOptionsForRegions(GEO_CATALOG, ['Alex'])).toEqual(['Alexandria']);

    expect(territoryOptionsForGeo(GEO_CATALOG)).toEqual([
      'Cairo East 1',
      'East Alex 1',
      'Faisal 1',
      'unknown',
    ]);
    expect(territoryOptionsForGeo(GEO_CATALOG, ['Cairo'])).toEqual(['Cairo East 1', 'Faisal 1']);
    expect(territoryOptionsForGeo(GEO_CATALOG, undefined, ['Cairo'])).toEqual([
      'Cairo East 1',
      'Faisal 1',
      'unknown',
    ]);
    // Region = Cairo AND Gov = Cairo excludes the region='unknown' brick
    expect(territoryOptionsForGeo(GEO_CATALOG, ['Cairo'], ['Cairo'])).toEqual([
      'Cairo East 1',
      'Faisal 1',
    ]);
    expect(territoryOptionsForGeo(GEO_CATALOG, ['Cairo'], ['Giza'])).toEqual(['Faisal 1']);
  });

  it('applies strict intersection for multi-gov territories while preserving reconciliation totals', () => {
    const ds = datasetFromRows([
      { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Faisal Cairo', Territory: 'Faisal 1', Chain: '', CustomerID: 'C1', CustomerName: 'Ph1', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 10, Value: 1000 },
      { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Faisal Giza', Territory: 'Faisal 1', Chain: '', CustomerID: 'C2', CustomerName: 'Ph2', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 20, Value: 2000 },
      { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Nasr City', Territory: 'Cairo East 1', Chain: '', CustomerID: 'C3', CustomerName: 'Ph3', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 5, Value: 500 },
      { Date: 202601, Line: 'L1', Brand: 'B1', Item: 'I1', MainType: 'Private', SubType: 'Private', Brick: 'Ghost', Territory: 'Other', Chain: '', CustomerID: 'C4', CustomerName: 'Ph4', Distributor: 'IBNSINA', TransactionType: 'Sales', Quantity: 3, Value: 300 },
    ]);
    const meta = buildMeta(ds);
    const res = analyze(ds, {
      period: defaultSelection(meta.availability),
      txTypes: [...TX_TYPES],
      line: null,
      lines: [],
      brands: [],
      items: [],
      mainTypes: [],
      drill: [],
    });

    const rec = reconcileBricks(res.levels.brick, GEO_CATALOG, 'value', {
      regions: ['Cairo'],
      govs: ['Giza'],
      territories: ['Faisal 1'],
    });
    expect(rec.geoFilterActive).toBe(true);
    expect(rec.mapped.map((p) => p.geo.name)).toEqual(['Faisal Giza']);
    expect(rec.mappedSums.cyV).toBe(2000);
    expectTotalsMatch(rec.reconciledTotalSums, res.totals, 'strict multi-gov intersection');
  });

  it('prunes cascading CheckboxFilterState across Region -> Gov -> Territory', () => {
    // Sticky exclude mode preserved when upstream keeps excluded option valid
    const nextReg = { mode: 'include' as const, values: ['Cairo'] };
    const regActive = resolveCheckboxFilter(nextReg, GEO_CATALOG.regions).checked;
    const govOpts = govOptionsForRegions(GEO_CATALOG, regActive);
    const prevGovExcl = { mode: 'exclude' as const, values: ['Giza'] };
    const nextGov = pruneCheckboxFilter(prevGovExcl, govOpts);
    expect(nextGov).toEqual({ mode: 'exclude', values: ['Giza'] });

    const govActive = resolveCheckboxFilter(nextGov, govOpts).checked;
    const terrOpts = territoryOptionsForGeo(GEO_CATALOG, regActive, govActive);
    expect(terrOpts).toEqual(['Cairo East 1', 'Faisal 1']);
    expect(pruneCheckboxFilter({ mode: 'include', values: ['Faisal 1', 'East Alex 1'] }, terrOpts)).toEqual({
      mode: 'include',
      values: ['Faisal 1'],
    });

    // Reset to ALL_CHECKED when upstream invalidates all included values
    expect(pruneCheckboxFilter({ mode: 'include', values: ['East Alex 1'] }, terrOpts)).toEqual(
      ALL_CHECKED,
    );
    // Reset to ALL_CHECKED when single-territory gov matches the sole option
    const gizaTerrOpts = territoryOptionsForGeo(GEO_CATALOG, ['Cairo'], ['Giza']);
    expect(gizaTerrOpts).toEqual(['Faisal 1']);
    expect(pruneCheckboxFilter({ mode: 'exclude', values: ['Faisal 1'] }, gizaTerrOpts)).toEqual(
      ALL_CHECKED,
    );
  });
});

describe('map hover tooltips, zoom-in labels & expanded spiderfy spacing', () => {
  it('formats hover tooltips with active-metric CY in YoY mode and consistent units in CY mode', () => {
    const yoyVal = formatBubbleHoverHtml({ name: 'Nasr <City>', py: 51750, cy: 64200, coLocated: true }, 'yoy', 'value');
    expect(yoyVal).toContain('Nasr &lt;City&gt;');
    expect(yoyVal).toContain('(approx.)');
    expect(yoyVal).toContain('YoY: <strong>+24%</strong> (+12,450)');
    expect(yoyVal).toContain('<br/>CY: <strong>EGP 64,200</strong>');

    const yoyUnits = formatBubbleHoverHtml({ name: 'Maadi', py: 50000, cy: 64200 }, 'yoy', 'units');
    expect(yoyUnits).toContain('YoY: <strong>+28%</strong> (+14,200)');
    expect(yoyUnits).toContain('<br/>CY: <strong>64,200 units</strong>');

    const cyVal = formatBubbleHoverHtml({ name: 'Maadi', py: 50000, cy: 64200 }, 'cy', 'value');
    expect(cyVal).toContain('CY: <strong>EGP 64,200</strong> · YoY +28%');

    const cyUnits = formatBubbleHoverHtml({ name: 'Maadi', py: 50000, cy: 64200 }, 'cy', 'units');
    expect(cyUnits).toContain('CY: <strong>64,200 units</strong> · YoY +28%');
  });

  it('formats mode-matched inside-bubble labels with compact abbreviations for huge percentages', () => {
    expect(formatBubbleInsideLabel({ cy: 124, growth: { kind: 'pct', value: 0.24 } }, 'yoy')).toBe('+24%');
    expect(formatBubbleInsideLabel({ cy: 88, growth: { kind: 'pct', value: -0.12 } }, 'yoy')).toBe('−12%');
    expect(formatBubbleInsideLabel({ cy: 100, growth: { kind: 'pct', value: 0 } }, 'yoy')).toBe('0%');
    expect(formatBubbleInsideLabel({ cy: 100, growth: { kind: 'new' } }, 'yoy')).toBe('New');
    expect(formatBubbleInsideLabel({ cy: 0, growth: { kind: 'lost', value: -1 } }, 'yoy')).toBe('−100%');
    expect(formatBubbleInsideLabel({ cy: 0, growth: { kind: 'none' } }, 'yoy')).toBe('');
    expect(formatBubbleInsideLabel({ cy: 1340, growth: { kind: 'pct', value: 12.4 } }, 'yoy')).toBe('+1.2K%');
    expect(formatBubbleInsideLabel({ cy: 1100, growth: { kind: 'pct', value: 10 } }, 'yoy')).toBe('+1K%');
    expect(formatBubbleInsideLabel({ cy: -1400, growth: { kind: 'pct', value: -15 } }, 'yoy')).toBe('−1.5K%');

    expect(formatBubbleInsideLabel({ cy: 64200, growth: { kind: 'pct', value: 0.24 } }, 'cy')).toBe('64.2K');
    expect(formatBubbleInsideLabel({ cy: 1300000, growth: { kind: 'pct', value: 0.1 } }, 'cy')).toBe('1.3M');
    expect(formatBubbleInsideLabel({ cy: 850, growth: { kind: 'pct', value: 0 } }, 'cy')).toBe('850');
    expect(formatBubbleInsideLabel({ cy: -450, growth: { kind: 'new' } }, 'cy')).toBe('−450');
    expect(formatBubbleInsideLabel({ cy: -0, growth: { kind: 'none' } }, 'cy')).toBe('0');
  });

  it('grows bubble radii smoothly from zoom 8.5 to 14 and computes per-bubble labelMinZoom', () => {
    expect(computeZoomedBubbleRadius(MIN_BUBBLE_RADIUS, 6)).toBe(MIN_BUBBLE_RADIUS);
    expect(computeZoomedBubbleRadius(MAX_BUBBLE_RADIUS, BUBBLE_ZOOM_START)).toBe(MAX_BUBBLE_RADIUS);

    const zooms = [BUBBLE_ZOOM_START, 9, 10, BUBBLE_ZOOM_MID, 12, 13, BUBBLE_ZOOM_END];
    for (let i = 1; i < zooms.length; i++) {
      expect(computeZoomedBubbleRadius(MIN_BUBBLE_RADIUS, zooms[i])).toBeGreaterThan(
        computeZoomedBubbleRadius(MIN_BUBBLE_RADIUS, zooms[i - 1]),
      );
      expect(computeZoomedBubbleRadius(MAX_BUBBLE_RADIUS, zooms[i])).toBeGreaterThan(
        computeZoomedBubbleRadius(MAX_BUBBLE_RADIUS, zooms[i - 1]),
      );
    }
    for (const z of zooms) {
      expect(computeZoomedBubbleRadius(MIN_BUBBLE_RADIUS, z)).toBeLessThan(
        computeZoomedBubbleRadius(MAX_BUBBLE_RADIUS, z),
      );
    }

    expect(computeLabelMinZoom(MAX_BUBBLE_RADIUS, '+24%')).toBe(9);
    expect(computeLabelMinZoom(MAX_BUBBLE_RADIUS, '−100%')).toBe(9);
    const smallMinZoom = computeLabelMinZoom(MIN_BUBBLE_RADIUS, '+24%');
    expect(smallMinZoom).toBeGreaterThan(9);
    expect(smallMinZoom).toBeLessThanOrEqual(14);
    expect(computeZoomedBubbleRadius(MIN_BUBBLE_RADIUS, smallMinZoom)).toBeGreaterThanOrEqual(
      requiredBubbleLabelRadius('+24%'),
    );
    expect(computeLabelMinZoom(MAX_BUBBLE_RADIUS, '')).toBe(99);
  });

  it('attaches label metadata in buildMapFeatureCollections with contrasting Lost colors', () => {
    const ds = makeFixtureDataset();
    const res = analyze(ds, {
      period: defaultSelection(buildMeta(ds).availability),
      txTypes: [...TX_TYPES],
      line: null,
      brands: [],
      items: [],
      mainTypes: [],
      drill: [],
    });
    const rec = reconcileBricks(res.levels.brick, FIXTURE_BRICKS, 'value');
    const yoy = buildMapFeatureCollections(rec.mapped, 'yoy', false);
    const cy = buildMapFeatureCollections(rec.mapped, 'cy', true);

    for (const f of [...yoy.bubbleFC.features, ...cy.bubbleFC.features]) {
      expect(typeof f.properties.label).toBe('string');
      expect(typeof f.properties.labelColor).toBe('string');
      expect(typeof f.properties.labelHaloColor).toBe('string');
      expect(typeof f.properties.labelMinZoom).toBe('number');
    }

    const lostSample = formatBubbleInsideLabel({ cy: 0, growth: { kind: 'lost', value: -1 } }, 'yoy');
    expect(lostSample).toBe('−100%');
    const lostVisual = getBubbleVisual({ py: 100, cy: 0, yoySegment: 'lost' }, 'yoy', 100, false);
    expect(lostVisual.badgeColor).not.toBe('#ffffff');
  });

  it('spaces expanded radius-22 spiderfied pins without overlap for 2, 3, 4, and 6 pins', () => {
    const minCenterDist = 2 * SPIDER_PIN_RADIUS + 4;
    for (const n of [2, 3, 4, 6]) {
      const pts = computeSpiderfyOffsets(n);
      expect(pts).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        expect(Math.hypot(a.dx - b.dx, a.dy - b.dy), `count=${n}`).toBeGreaterThanOrEqual(minCenterDist);
      }
    }
  });
});
