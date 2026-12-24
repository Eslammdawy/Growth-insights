import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { AlertCircle, KeyRound, Loader2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { BrickPopupCard } from '../components/map/BrickPopupCard';
import { MapControlPanel } from '../components/map/MapControlPanel';
import { MapLegend } from '../components/map/MapLegend';
import {
  BricksCatalog,
  coordKeyOf,
  govOptionsForRegions,
  loadBricksCatalog,
  territoryOptionsForGeo,
} from '../lib/bricks';
import {
  ALL_CHECKED,
  CheckboxFilterState,
  pruneCheckboxFilter,
  resolveCheckboxFilter,
} from '../lib/checkboxFilter';
import {
  BasemapKey,
  createCartoTransformRequest,
  findFirstLabelLayerId,
  getCartoApiKey,
  getCartoStyleUrl,
  getRtlPluginUrl,
  pickClusterTextFont,
} from '../lib/carto';
import { fmtCompact, fmtGrowth, fmtMetric, fmtSigned } from '../lib/format';
import { getHashSnapshot, serializeHashState, subscribeHash } from '../lib/hashState';
import {
  MapBubbleProperties,
  MapMode,
  MappedBrickPoint,
  buildFilteredBricksCsv,
  buildMapFeatureCollections,
  computeClusterMetrics,
  computeMapFitPadding,
  computeSpiderfyOffsets,
  getVisibleBricksKey,
  reconcileBricks,
} from '../lib/mapData';
import { useDashboardStore } from '../store/useDashboardStore';

const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

const SRC_HEAT = 'sga-heat-src';
const SRC_BUBBLES = 'sga-bubbles-src';
const SRC_CLUSTERS = 'sga-cluster-src';
const SRC_SPIDER_LEGS = 'sga-spider-legs-src';
const SRC_SPIDER_PTS = 'sga-spider-pts-src';

const LYR_HEAT = 'sga-heat';
const LYR_BUBBLES = 'sga-bubbles';
const LYR_BUBBLES_BADGE = 'sga-bubbles-badge';
const LYR_CLUSTERS = 'sga-clusters';
const LYR_CLUSTER_LABEL = 'sga-cluster-label';
const LYR_UNCLUSTERED = 'sga-unclustered';
const LYR_UNCLUSTERED_BADGE = 'sga-unclustered-badge';
const LYR_SPIDER_LEGS = 'sga-spider-legs';
const LYR_SPIDER_PTS = 'sga-spider-pts';
const LYR_SPIDER_BADGE = 'sga-spider-badge';

function buildClusterLabelExpr(mode: MapMode): maplibregl.ExpressionSpecification {
  if (mode === 'cy') {
    return ['get', 'point_count_abbreviated'];
  }
  // Exact weighted YoY % from summed CY and summed PY (never average individual percentages)
  const diff: maplibregl.ExpressionSpecification = ['-', ['get', 'sumCy'], ['get', 'sumPy']];
  const absPy: maplibregl.ExpressionSpecification = ['abs', ['get', 'sumPy']];
  const pct: maplibregl.ExpressionSpecification = ['round', ['*', ['/', diff, absPy], 100]];
  return [
    'case',
    ['all', ['<', absPy, 0.000001], ['<', ['abs', ['get', 'sumCy']], 0.000001]],
    '0%',
    ['<', absPy, 0.000001],
    'New',
    ['all', ['<', ['abs', ['get', 'sumCy']], 0.000001], ['>', ['get', 'sumPy'], 0]],
    '−100%',
    ['>', pct, 0],
    ['concat', '+', ['to-string', pct], '%'],
    ['<', pct, 0],
    ['concat', '−', ['to-string', ['abs', pct]], '%'],
    '0%',
  ];
}

function buildClusterColorExpr(mode: MapMode): maplibregl.ExpressionSpecification {
  if (mode === 'cy') {
    return [
      'case',
      ['<', ['get', 'sumCy'], 0],
      '#ef4444',
      ['>', ['get', 'sumCy'], 0],
      '#2563eb',
      '#64748b',
    ];
  }
  const diff: maplibregl.ExpressionSpecification = ['-', ['get', 'sumCy'], ['get', 'sumPy']];
  return [
    'case',
    ['>', diff, 0.000001],
    '#059669',
    ['<', diff, -0.000001],
    '#e11d48',
    '#64748b',
  ];
}

function buildClusterStrokeExpr(mode: MapMode): maplibregl.ExpressionSpecification | string {
  if (mode === 'cy') {
    return [
      'case',
      ['<', ['get', 'sumCy'], 0],
      '#991b1b',
      '#ffffff',
    ];
  }
  return '#ffffff';
}

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const MapPage: React.FC = () => {
  const apiKey = useMemo(() => getCartoApiKey(), []);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null);
  const detailPopupRef = useRef<maplibregl.Popup | null>(null);
  const popupHostRef = useRef<HTMLDivElement | null>(null);
  const lastFittedKeyRef = useRef<string>('');
  const pendingResetFitRef = useRef<boolean>(false);
  const mapLoadedRef = useRef(false);

  const [catalog, setCatalog] = useState<BricksCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [mode, setMode] = useState<MapMode>('yoy');
  const [showBubbles, setShowBubbles] = useState(true);
  const [showClusters, setShowClusters] = useState(false);
  const [showHeat, setShowHeat] = useState(false);
  const [regionFilter, setRegionFilter] = useState<CheckboxFilterState>(ALL_CHECKED);
  const [govFilter, setGovFilter] = useState<CheckboxFilterState>(ALL_CHECKED);
  const [territoryFilter, setTerritoryFilter] = useState<CheckboxFilterState>(ALL_CHECKED);
  const [basemap, setBasemap] = useState<BasemapKey>('street');
  const [panelOpen, setPanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  );
  const [selectedPoint, setSelectedPoint] = useState<MappedBrickPoint | null>(null);
  const [popupLngLat, setPopupLngLat] = useState<[number, number] | null>(null);
  const [spiderCoordKey, setSpiderCoordKey] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [resetFitTick, setResetFitTick] = useState(0);
  const prevPanelOpenRef = useRef<boolean>(panelOpen);

  const {
    meta,
    result,
    loading,
    analyzing,
    error,
    loadSampleData,
    metric,
    period,
    lines,
    mainTypes,
    subTypes,
    distributors,
    excludedDistributors,
    territories,
    txTypes,
    brands,
    items,
    drill,
    driverLevel,
    showReturns,
    itemsByRow,
    fetchItems,
    resetFilters,
    theme,
    setTheme,
    syncFromHash,
  } = useDashboardStore(
    useShallow((s) => ({
      meta: s.meta,
      result: s.result,
      loading: s.loading,
      analyzing: s.analyzing,
      error: s.error,
      loadSampleData: s.loadSampleData,
      metric: s.metric,
      period: s.period,
      lines: s.lines,
      mainTypes: s.mainTypes,
      subTypes: s.subTypes,
      distributors: s.distributors,
      excludedDistributors: s.excludedDistributors,
      territories: s.territories,
      txTypes: s.txTypes,
      brands: s.brands,
      items: s.items,
      drill: s.drill,
      driverLevel: s.driverLevel,
      showReturns: s.showReturns,
      itemsByRow: s.itemsByRow,
      fetchItems: s.fetchItems,
      resetFilters: s.resetFilters,
      theme: s.theme,
      setTheme: s.setTheme,
      syncFromHash: s.syncFromHash,
    })),
  );

  const isDark = theme === 'dark';
  const isDarkBasemap = basemap === 'dark';

  // Set page title & sync <html class="dark">
  useEffect(() => {
    document.title = 'Sales Map — Sales Growth Overview';
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  // Listen to cross-tab theme updates via localStorage
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'sga-theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
        setTheme(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setTheme]);

  // Subscribe to URL hash updates
  const hash = useSyncExternalStore(subscribeHash, getHashSnapshot, () => '');
  useEffect(() => {
    if (meta) syncFromHash(hash);
  }, [hash, meta, syncFromHash]);

  // Load sales dataset + bricks catalog in parallel
  useEffect(() => {
    void loadSampleData();
    loadBricksCatalog()
      .then((c) => setCatalog(c))
      .catch((err) => setCatalogError(err instanceof Error ? err.message : String(err)));
  }, [loadSampleData]);

  const regionOptions = useMemo(() => catalog?.regions ?? [], [catalog]);
  const resolvedRegions = useMemo(
    () => resolveCheckboxFilter(regionFilter, regionOptions),
    [regionFilter, regionOptions],
  );
  const activeRegions = useMemo(
    () => (resolvedRegions.isActive ? resolvedRegions.checked : []),
    [resolvedRegions],
  );

  const govOptions = useMemo(
    () => (catalog ? govOptionsForRegions(catalog, activeRegions) : []),
    [catalog, activeRegions],
  );
  const resolvedGovs = useMemo(
    () => resolveCheckboxFilter(govFilter, govOptions),
    [govFilter, govOptions],
  );
  const activeGovs = useMemo(
    () => (resolvedGovs.isActive ? resolvedGovs.checked : []),
    [resolvedGovs],
  );

  const territoryOptions = useMemo(
    () => (catalog ? territoryOptionsForGeo(catalog, activeRegions, activeGovs) : []),
    [catalog, activeRegions, activeGovs],
  );
  const resolvedTerritories = useMemo(
    () => resolveCheckboxFilter(territoryFilter, territoryOptions),
    [territoryFilter, territoryOptions],
  );
  const activeTerritories = useMemo(
    () => (resolvedTerritories.isActive ? resolvedTerritories.checked : []),
    [resolvedTerritories],
  );

  // Reconcile bricks against report totals
  const reconciled = useMemo(() => {
    if (!result || !catalog) return null;
    return reconcileBricks(result.levels.brick, catalog, metric, {
      regions: activeRegions,
      govs: activeGovs,
      territories: activeTerritories,
    });
  }, [result, catalog, metric, activeRegions, activeGovs, activeTerritories]);

  // Build MapLibre FeatureCollections
  const featureData = useMemo(() => {
    if (!reconciled) {
      return {
        bubbleFC: EMPTY_FC as FeatureCollection<Point, MapBubbleProperties>,
        heatFC: EMPTY_FC,
        maxSizeMetric: 0,
        maxPosCy: 0,
      };
    }
    return buildMapFeatureCollections(reconciled.mapped, mode, isDarkBasemap);
  }, [reconciled, mode, isDarkBasemap]);

  const visibleBricksKey = useMemo(
    () => (reconciled ? getVisibleBricksKey(reconciled.mapped) : ''),
    [reconciled],
  );

  // Lookup helpers kept in refs for stable MapLibre event handlers
  const latestStateRef = useRef({
    reconciled,
    mode,
    metric,
    featureData,
    showBubbles,
    showClusters,
    showHeat,
    spiderCoordKey,
    panelOpen,
  });
  latestStateRef.current = {
    reconciled,
    mode,
    metric,
    featureData,
    showBubbles,
    showClusters,
    showHeat,
    spiderCoordKey,
    panelOpen,
  };

  // Prune selected governorates & territories when upstream geo filters change
  const handleRegionFilterChange = useCallback(
    (nextRegion: CheckboxFilterState) => {
      setRegionFilter(nextRegion);
      if (!catalog) return;
      const nextRegResolved = resolveCheckboxFilter(nextRegion, catalog.regions);
      const nextActiveRegs = nextRegResolved.isActive ? nextRegResolved.checked : [];
      const nextGovOpts = govOptionsForRegions(catalog, nextActiveRegs);
      const nextGov = pruneCheckboxFilter(govFilter, nextGovOpts);
      setGovFilter(nextGov);
      const nextGovResolved = resolveCheckboxFilter(nextGov, nextGovOpts);
      const nextActiveGovs = nextGovResolved.isActive ? nextGovResolved.checked : [];
      const nextTerrOpts = territoryOptionsForGeo(catalog, nextActiveRegs, nextActiveGovs);
      setTerritoryFilter((prev) => pruneCheckboxFilter(prev, nextTerrOpts));
    },
    [catalog, govFilter],
  );

  const handleGovFilterChange = useCallback(
    (nextGov: CheckboxFilterState) => {
      setGovFilter(nextGov);
      if (!catalog) return;
      const nextGovResolved = resolveCheckboxFilter(nextGov, govOptions);
      const nextActiveGovs = nextGovResolved.isActive ? nextGovResolved.checked : [];
      const nextTerrOpts = territoryOptionsForGeo(catalog, activeRegions, nextActiveGovs);
      setTerritoryFilter((prev) => pruneCheckboxFilter(prev, nextTerrOpts));
    },
    [catalog, govOptions, activeRegions],
  );

  // Build spiderfy GeoJSON in screen-pixel space for overlapping pins
  const updateSpiderfyLayers = useCallback((coordKey: string | null) => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const legsSrc = map.getSource(SRC_SPIDER_LEGS) as maplibregl.GeoJSONSource | undefined;
    const ptsSrc = map.getSource(SRC_SPIDER_PTS) as maplibregl.GeoJSONSource | undefined;
    if (!legsSrc || !ptsSrc) return;

    if (!coordKey) {
      legsSrc.setData(EMPTY_FC);
      ptsSrc.setData(EMPTY_FC);
      return;
    }

    const { featureData: fd } = latestStateRef.current;
    const group = fd.bubbleFC.features.filter((f) => f.properties.coordKey === coordKey);
    if (group.length < 2) {
      legsSrc.setData(EMPTY_FC);
      ptsSrc.setData(EMPTY_FC);
      return;
    }

    const anchor = group[0].geometry.coordinates as [number, number];
    const centerPx = map.project(anchor);
    const offsets = computeSpiderfyOffsets(group.length);
    const legFeatures: Feature<LineString>[] = [];
    const ptFeatures: Feature<Point, MapBubbleProperties>[] = [];

    group.forEach((f, idx) => {
      const target = map.unproject([centerPx.x + offsets[idx].dx, centerPx.y + offsets[idx].dy]);
      legFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [anchor, [target.lng, target.lat]],
        },
        properties: {},
      });
      ptFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [target.lng, target.lat],
        },
        properties: { ...f.properties },
      });
    });

    legsSrc.setData({ type: 'FeatureCollection', features: legFeatures });
    ptsSrc.setData({ type: 'FeatureCollection', features: ptFeatures });
  }, []);

  // Dynamically add/restore all custom data layers (zero hardcoded CARTO layer names/fonts)
  const ensureDataLayers = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const styleLayers = map.getStyle()?.layers;
    const labelBeforeId = findFirstLabelLayerId(styleLayers);
    const clusterFont = pickClusterTextFont(styleLayers);
    const { showBubbles: sb, showClusters: sc, showHeat: sh, mode: curMode } = latestStateRef.current;

    if (!map.getSource(SRC_HEAT)) {
      map.addSource(SRC_HEAT, { type: 'geojson', data: EMPTY_FC });
    }
    if (!map.getLayer(LYR_HEAT)) {
      map.addLayer(
        {
          id: LYR_HEAT,
          type: 'heatmap',
          source: SRC_HEAT,
          layout: { visibility: sh ? 'visible' : 'none' },
          paint: {
            'heatmap-weight': ['get', 'weight'],
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 4, 0.85, 10, 1.85, 14, 2.4],
            'heatmap-color':
              curMode === 'yoy'
                ? [
                    'interpolate',
                    ['linear'],
                    ['heatmap-density'],
                    0,
                    'rgba(99, 102, 241, 0)',
                    0.22,
                    'rgba(99, 102, 241, 0.45)',
                    0.48,
                    'rgba(16, 185, 129, 0.68)',
                    0.75,
                    'rgba(245, 158, 11, 0.85)',
                    1,
                    'rgba(225, 29, 72, 0.92)',
                  ]
                : [
                    'interpolate',
                    ['linear'],
                    ['heatmap-density'],
                    0,
                    'rgba(56, 189, 248, 0)',
                    0.18,
                    'rgba(56, 189, 248, 0.55)',
                    0.42,
                    'rgba(37, 99, 235, 0.72)',
                    0.68,
                    'rgba(250, 204, 21, 0.85)',
                    0.86,
                    'rgba(249, 115, 22, 0.92)',
                    1,
                    'rgba(220, 38, 38, 0.96)',
                  ],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 4, 18, 8, 28, 12, 42],
            'heatmap-opacity': 0.72,
          },
        },
        labelBeforeId,
      );
    }

    if (!map.getSource(SRC_BUBBLES)) {
      map.addSource(SRC_BUBBLES, { type: 'geojson', data: EMPTY_FC });
    }
    if (!map.getLayer(LYR_BUBBLES)) {
      map.addLayer({
        id: LYR_BUBBLES,
        type: 'circle',
        source: SRC_BUBBLES,
        layout: {
          visibility: sb ? 'visible' : 'none',
          'circle-sort-key': ['get', 'sortKey'],
        },
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'fillColor'],
          'circle-opacity': ['get', 'fillOpacity'],
          'circle-stroke-color': ['get', 'strokeColor'],
          'circle-stroke-width': ['get', 'strokeWidth'],
        },
      });
    }
    if (!map.getLayer(LYR_BUBBLES_BADGE)) {
      const layout: maplibregl.SymbolLayerSpecification['layout'] = {
        visibility: sb ? 'visible' : 'none',
        'text-field': ['get', 'badge'],
        'text-size': 12,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      };
      if (clusterFont) layout['text-font'] = clusterFont;
      map.addLayer({
        id: LYR_BUBBLES_BADGE,
        type: 'symbol',
        source: SRC_BUBBLES,
        filter: ['!=', ['get', 'badge'], ''],
        layout,
        paint: {
          'text-color': ['get', 'badgeColor'],
        },
      });
    }

    if (!map.getSource(SRC_CLUSTERS)) {
      map.addSource(SRC_CLUSTERS, {
        type: 'geojson',
        data: EMPTY_FC,
        cluster: true,
        clusterMaxZoom: 12,
        clusterRadius: 48,
        clusterProperties: {
          sumCy: ['+', ['get', 'cy']],
          sumPy: ['+', ['get', 'py']],
          sumCyV: ['+', ['get', 'cyV']],
          sumPyV: ['+', ['get', 'pyV']],
          sumCyQ: ['+', ['get', 'cyQ']],
          sumPyQ: ['+', ['get', 'pyQ']],
        },
      });
    }
    if (!map.getLayer(LYR_CLUSTERS)) {
      map.addLayer({
        id: LYR_CLUSTERS,
        type: 'circle',
        source: SRC_CLUSTERS,
        filter: ['has', 'point_count'],
        layout: { visibility: sc ? 'visible' : 'none' },
        paint: {
          'circle-color': buildClusterColorExpr(curMode),
          'circle-radius': ['step', ['get', 'point_count'], 20, 10, 26, 30, 32],
          'circle-opacity': 0.92,
          'circle-stroke-width': 2.2,
          'circle-stroke-color': buildClusterStrokeExpr(curMode),
        },
      });
    }
    if (!map.getLayer(LYR_CLUSTER_LABEL)) {
      const layout: maplibregl.SymbolLayerSpecification['layout'] = {
        visibility: sc ? 'visible' : 'none',
        'text-field': buildClusterLabelExpr(curMode),
        'text-size': 11,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      };
      if (clusterFont) layout['text-font'] = clusterFont;
      map.addLayer({
        id: LYR_CLUSTER_LABEL,
        type: 'symbol',
        source: SRC_CLUSTERS,
        filter: ['has', 'point_count'],
        layout,
        paint: {
          'text-color': '#ffffff',
        },
      });
    }
    if (!map.getLayer(LYR_UNCLUSTERED)) {
      map.addLayer({
        id: LYR_UNCLUSTERED,
        type: 'circle',
        source: SRC_CLUSTERS,
        filter: ['!', ['has', 'point_count']],
        layout: {
          visibility: sc ? 'visible' : 'none',
          'circle-sort-key': ['get', 'sortKey'],
        },
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'fillColor'],
          'circle-opacity': ['get', 'fillOpacity'],
          'circle-stroke-color': ['get', 'strokeColor'],
          'circle-stroke-width': ['get', 'strokeWidth'],
        },
      });
    }
    if (!map.getLayer(LYR_UNCLUSTERED_BADGE)) {
      const layout: maplibregl.SymbolLayerSpecification['layout'] = {
        visibility: sc ? 'visible' : 'none',
        'text-field': ['get', 'badge'],
        'text-size': 12,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      };
      if (clusterFont) layout['text-font'] = clusterFont;
      map.addLayer({
        id: LYR_UNCLUSTERED_BADGE,
        type: 'symbol',
        source: SRC_CLUSTERS,
        filter: ['all', ['!', ['has', 'point_count']], ['!=', ['get', 'badge'], '']],
        layout,
        paint: {
          'text-color': ['get', 'badgeColor'],
        },
      });
    }

    // Spiderfy connector legs & spread pins (always on top)
    if (!map.getSource(SRC_SPIDER_LEGS)) {
      map.addSource(SRC_SPIDER_LEGS, { type: 'geojson', data: EMPTY_FC });
    }
    if (!map.getLayer(LYR_SPIDER_LEGS)) {
      map.addLayer({
        id: LYR_SPIDER_LEGS,
        type: 'line',
        source: SRC_SPIDER_LEGS,
        paint: {
          'line-color': '#475569',
          'line-width': 1.8,
          'line-dasharray': [2, 2],
        },
      });
    }
    if (!map.getSource(SRC_SPIDER_PTS)) {
      map.addSource(SRC_SPIDER_PTS, { type: 'geojson', data: EMPTY_FC });
    }
    if (!map.getLayer(LYR_SPIDER_PTS)) {
      map.addLayer({
        id: LYR_SPIDER_PTS,
        type: 'circle',
        source: SRC_SPIDER_PTS,
        paint: {
          'circle-radius': 11,
          'circle-color': ['get', 'fillColor'],
          'circle-opacity': 0.96,
          'circle-stroke-color': ['get', 'strokeColor'],
          'circle-stroke-width': 2.5,
        },
      });
    }
    if (!map.getLayer(LYR_SPIDER_BADGE)) {
      const layout: maplibregl.SymbolLayerSpecification['layout'] = {
        'text-field': ['get', 'badge'],
        'text-size': 11,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      };
      if (clusterFont) layout['text-font'] = clusterFont;
      map.addLayer({
        id: LYR_SPIDER_BADGE,
        type: 'symbol',
        source: SRC_SPIDER_PTS,
        filter: ['!=', ['get', 'badge'], ''],
        layout,
        paint: {
          'text-color': ['get', 'badgeColor'],
        },
      });
    }
  }, []);

  const syncDataAndVisibility = useCallback(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const {
      featureData: fd,
      showBubbles: sb,
      showClusters: sc,
      showHeat: sh,
      mode: curMode,
      spiderCoordKey: spKey,
    } = latestStateRef.current;

    (map.getSource(SRC_HEAT) as maplibregl.GeoJSONSource | undefined)?.setData(fd.heatFC);
    (map.getSource(SRC_BUBBLES) as maplibregl.GeoJSONSource | undefined)?.setData(fd.bubbleFC);
    (map.getSource(SRC_CLUSTERS) as maplibregl.GeoJSONSource | undefined)?.setData(fd.bubbleFC);

    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
      }
    };
    setVis(LYR_HEAT, sh);
    setVis(LYR_BUBBLES, sb);
    setVis(LYR_BUBBLES_BADGE, sb);
    setVis(LYR_CLUSTERS, sc);
    setVis(LYR_CLUSTER_LABEL, sc);
    setVis(LYR_UNCLUSTERED, sc);
    setVis(LYR_UNCLUSTERED_BADGE, sc);

    if (map.getLayer(LYR_CLUSTERS)) {
      map.setPaintProperty(LYR_CLUSTERS, 'circle-color', buildClusterColorExpr(curMode));
      map.setPaintProperty(LYR_CLUSTERS, 'circle-stroke-color', buildClusterStrokeExpr(curMode));
    }
    if (map.getLayer(LYR_CLUSTER_LABEL)) {
      map.setLayoutProperty(LYR_CLUSTER_LABEL, 'text-field', buildClusterLabelExpr(curMode));
    }
    if (map.getLayer(LYR_HEAT)) {
      map.setPaintProperty(
        LYR_HEAT,
        'heatmap-color',
        curMode === 'yoy'
          ? [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(99, 102, 241, 0)',
              0.22,
              'rgba(99, 102, 241, 0.45)',
              0.48,
              'rgba(16, 185, 129, 0.68)',
              0.75,
              'rgba(245, 158, 11, 0.85)',
              1,
              'rgba(225, 29, 72, 0.92)',
            ]
          : [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(56, 189, 248, 0)',
              0.18,
              'rgba(56, 189, 248, 0.55)',
              0.42,
              'rgba(37, 99, 235, 0.72)',
              0.68,
              'rgba(250, 204, 21, 0.85)',
              0.86,
              'rgba(249, 115, 22, 0.92)',
              1,
              'rgba(220, 38, 38, 0.96)',
            ],
      );
    }

    updateSpiderfyLayers(spKey);
  }, [updateSpiderfyLayers]);

  const fitToData = useCallback((duration = 600) => {
    const map = mapRef.current;
    const { reconciled: rec, panelOpen: isPanelOpen } = latestStateRef.current;
    if (!map || !mapLoadedRef.current || !rec || rec.mapped.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const p of rec.mapped) bounds.extend([p.geo.lon, p.geo.lat]);
    const padding = computeMapFitPadding(window.innerWidth, isPanelOpen);
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    if (sw.lng === ne.lng && sw.lat === ne.lat) {
      map.easeTo({ center: [sw.lng, sw.lat], zoom: 11.5, duration, padding });
    } else {
      map.fitBounds(bounds, { padding, maxZoom: 12, duration });
    }
  }, []);

  // Initialize MapLibre once
  useEffect(() => {
    if (!apiKey || !mapContainerRef.current || mapRef.current) return;

    // Lazy-load self-hosted Arabic RTL plugin 0.3.0 from document.baseURI
    try {
      if (
        typeof maplibregl.getRTLTextPluginStatus === 'function' &&
        maplibregl.getRTLTextPluginStatus() === 'unavailable'
      ) {
        const res = maplibregl.setRTLTextPlugin(getRtlPluginUrl(), true);
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
      }
    } catch {
      // Ignore if already registered
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: getCartoStyleUrl(basemap, apiKey),
      transformRequest: createCartoTransformRequest(apiKey),
      center: [30.8, 28.5],
      zoom: 5.5,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'sga-map-hover-popup',
    });
    hoverPopupRef.current = hoverPopup;

    const popupHost = document.createElement('div');
    popupHostRef.current = popupHost;
    const detailPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      maxWidth: '310px',
      offset: 12,
      className: 'sga-map-detail-popup',
    }).setDOMContent(popupHost);
    detailPopupRef.current = detailPopup;

    const renderPointHoverHtml = (props: Record<string, unknown>) => {
      const { mode: curMode, metric: curMetric } = latestStateRef.current;
      const name = String(props.name ?? '');
      const cy = Number(props.cy ?? 0);
      const py = Number(props.py ?? 0);
      const delta = cy - py;
      const cm = computeClusterMetrics(py, cy);
      const coLoc = Boolean(props.coLocated) ? ' <span style="opacity:.75">(approx.)</span>' : '';
      if (curMode === 'yoy') {
        return `<strong>${escapeHtml(name)}</strong>${coLoc}<br/>YoY: <strong>${escapeHtml(
          fmtGrowth(cm.growth),
        )}</strong> (${escapeHtml(fmtSigned(delta, curMetric, false))})`;
      }
      return `<strong>${escapeHtml(name)}</strong>${coLoc}<br/>CY: <strong>${escapeHtml(
        fmtMetric(cy, curMetric, false),
      )}</strong> · YoY ${escapeHtml(fmtGrowth(cm.growth))}`;
    };

    const bindPointEvents = (layerId: string, allowSpiderfy: boolean) => {
      map.on('mouseenter', layerId, (e) => {
        if (!e.features?.length) return;
        map.getCanvas().style.cursor = 'pointer';
        const coords = (e.features[0].geometry as Point).coordinates.slice() as [number, number];
        hoverPopup
          .setLngLat(coords)
          .setHTML(renderPointHoverHtml(e.features[0].properties ?? {}))
          .addTo(map);
      });
      map.on('mousemove', layerId, (e) => {
        if (!e.features?.length) return;
        const coords = (e.features[0].geometry as Point).coordinates.slice() as [number, number];
        hoverPopup.setLngLat(coords).setHTML(renderPointHoverHtml(e.features[0].properties ?? {}));
      });
      map.on('mouseleave', layerId, () => {
        map.getCanvas().style.cursor = '';
        hoverPopup.remove();
      });
      map.on('click', layerId, (e) => {
        if (!e.features?.length) return;
        e.originalEvent.stopPropagation();
        const props = e.features[0].properties ?? {};
        const key = String(props.key ?? '');
        const coordKey = String(props.coordKey ?? '');
        const coords = (e.features[0].geometry as Point).coordinates.slice() as [number, number];
        const rec = latestStateRef.current.reconciled;
        if (!rec) return;

        // Click-to-spiderfy if multiple visible bricks share exact coordinates
        if (allowSpiderfy && coordKey) {
          const sameCoord = rec.mapped.filter((p) => coordKeyOf(p.geo.lat, p.geo.lon) === coordKey);
          if (sameCoord.length > 1) {
            hoverPopup.remove();
            setSelectedPoint(null);
            setPopupLngLat(null);
            setSpiderCoordKey(coordKey);
            updateSpiderfyLayers(coordKey);
            return;
          }
        }

        const hit = rec.mapped.find((p) => p.key === key);
        if (!hit) return;
        hoverPopup.remove();
        setSelectedPoint(hit);
        setPopupLngLat(allowSpiderfy ? [hit.geo.lon, hit.geo.lat] : coords);
      });
    };

    bindPointEvents(LYR_BUBBLES, true);
    bindPointEvents(LYR_UNCLUSTERED, true);
    bindPointEvents(LYR_SPIDER_PTS, false);

    map.on('mouseenter', LYR_CLUSTERS, (e) => {
      if (!e.features?.length) return;
      map.getCanvas().style.cursor = 'pointer';
      const props = e.features[0].properties ?? {};
      const coords = (e.features[0].geometry as Point).coordinates.slice() as [number, number];
      const cm = computeClusterMetrics(Number(props.sumPy ?? 0), Number(props.sumCy ?? 0));
      const { metric: curMetric } = latestStateRef.current;
      hoverPopup
        .setLngLat(coords)
        .setHTML(
          `<strong>${props.point_count} Bricks</strong><br/>` +
            `CY: ${escapeHtml(fmtCompact(cm.cy))} · PY: ${escapeHtml(fmtCompact(cm.py))}<br/>` +
            `YoY: <strong>${escapeHtml(fmtGrowth(cm.growth))}</strong> (${escapeHtml(
              fmtSigned(cm.delta, curMetric, false),
            )})`,
        )
        .addTo(map);
    });
    map.on('mouseleave', LYR_CLUSTERS, () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.remove();
    });
    map.on('click', LYR_CLUSTERS, async (e) => {
      const features = map.queryRenderedFeatures(e.point, { layers: [LYR_CLUSTERS] });
      if (!features.length) return;
      const clusterId = features[0].properties?.cluster_id;
      const coords = (features[0].geometry as Point).coordinates.slice() as [number, number];
      const src = map.getSource(SRC_CLUSTERS) as maplibregl.GeoJSONSource | undefined;
      if (!src || clusterId === undefined) return;
      try {
        const zoom = await src.getClusterExpansionZoom(clusterId);
        hoverPopup.remove();
        map.easeTo({ center: coords, zoom: Math.min(zoom + 0.5, 14), duration: 420 });
      } catch {
        // Ignore expansion errors
      }
    });

    // Clear spiderfy / popup on blank map click
    map.on('click', (e) => {
      const hits = map.queryRenderedFeatures(e.point, {
        layers: [LYR_BUBBLES, LYR_UNCLUSTERED, LYR_CLUSTERS, LYR_SPIDER_PTS].filter((id) =>
          Boolean(map.getLayer(id)),
        ),
      });
      if (hits.length === 0) {
        setSpiderCoordKey(null);
        updateSpiderfyLayers(null);
        setSelectedPoint(null);
        setPopupLngLat(null);
      }
    });

    map.on('move', () => {
      if (latestStateRef.current.spiderCoordKey) {
        updateSpiderfyLayers(latestStateRef.current.spiderCoordKey);
      }
    });

    map.on('style.load', () => {
      if (!mapLoadedRef.current) return;
      ensureDataLayers();
      syncDataAndVisibility();
    });

    map.on('load', () => {
      mapLoadedRef.current = true;
      ensureDataLayers();
      syncDataAndVisibility();
      setMapReady(true);
    });

    return () => {
      mapLoadedRef.current = false;
      hoverPopup.remove();
      detailPopup.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Switch basemap style cleanly when basemap changes
  const prevBasemapRef = useRef<BasemapKey>(basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !apiKey || prevBasemapRef.current === basemap) return;
    prevBasemapRef.current = basemap;
    hoverPopupRef.current?.remove();
    map.setStyle(getCartoStyleUrl(basemap, apiKey), { diff: false });
  }, [basemap, apiKey]);

  // Push updated data & visibility to MapLibre
  useEffect(() => {
    if (!mapReady) return;
    syncDataAndVisibility();
  }, [mapReady, featureData, showBubbles, showClusters, showHeat, mode, spiderCoordKey, reconciled, syncDataAndVisibility]);

  // Auto-fit viewport when visible bricks change, Reset is pressed, or desktop panel toggles
  useEffect(() => {
    if (!mapReady || analyzing || !visibleBricksKey) return;
    const bricksChanged = visibleBricksKey !== lastFittedKeyRef.current;
    const panelToggledOnDesktop =
      prevPanelOpenRef.current !== panelOpen && window.innerWidth >= 640;
    prevPanelOpenRef.current = panelOpen;

    if (bricksChanged || pendingResetFitRef.current || panelToggledOnDesktop) {
      lastFittedKeyRef.current = visibleBricksKey;
      pendingResetFitRef.current = false;
      fitToData(550);
    }
  }, [mapReady, analyzing, visibleBricksKey, panelOpen, resetFitTick, fitToData]);

  // Keep open popup and spiderfy in sync when reconciled bricks change
  useEffect(() => {
    setSelectedPoint((prev) => {
      if (!prev) return null;
      const match = reconciled?.mapped.find((p) => p.key === prev.key);
      if (!match) {
        setPopupLngLat(null);
        return null;
      }
      return match === prev ? prev : match;
    });
    if (spiderCoordKey) {
      const count =
        reconciled?.mapped.filter((p) => coordKeyOf(p.geo.lat, p.geo.lon) === spiderCoordKey)
          .length ?? 0;
      if (count < 2) {
        setSpiderCoordKey(null);
      }
    }
  }, [reconciled, spiderCoordKey]);

  // Sync React portal popup with selectedPoint / popupLngLat
  useEffect(() => {
    const map = mapRef.current;
    const popup = detailPopupRef.current;
    if (!map || !popup) return;
    if (selectedPoint && popupLngLat) {
      popup.setLngLat(popupLngLat).addTo(map);
    } else {
      popup.remove();
    }
  }, [selectedPoint, popupLngLat]);

  // CSV export
  const handleExportCsv = useCallback(() => {
    if (!reconciled || reconciled.mapped.length === 0) return;
    const csv = buildFilteredBricksCsv(reconciled.mapped, mode, metric);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hpg_sales_map_${mode}_${metric}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [reconciled, mode, metric]);

  const handleResetAll = useCallback(() => {
    resetFilters();
    setRegionFilter(ALL_CHECKED);
    setGovFilter(ALL_CHECKED);
    setTerritoryFilter(ALL_CHECKED);
    setSpiderCoordKey(null);
    setSelectedPoint(null);
    setPopupLngLat(null);
    updateSpiderfyLayers(null);
    pendingResetFitRef.current = true;
    setResetFitTick((n) => n + 1);
  }, [resetFilters, updateSpiderfyLayers]);

  // Build "Report" URL (preserves active filters, strips ?view=map)
  const reportHref = useMemo(() => {
    const base = new URL('./', document.baseURI);
    base.hash = serializeHashState({
      metric,
      line: lines[0] ?? null,
      lines,
      period,
      mainTypes,
      subTypes,
      distributors,
      excludedDistributors,
      territories,
      txTypes,
      brands,
      items,
      drill,
      driverLevel,
      showReturns,
    });
    return base.href;
  }, [
    metric,
    lines,
    period,
    mainTypes,
    subTypes,
    distributors,
    excludedDistributors,
    territories,
    txTypes,
    brands,
    items,
    drill,
    driverLevel,
    showReturns,
  ]);

  const selectedBrickReportUrl = useMemo(() => {
    if (!selectedPoint) return reportHref;
    const nextDrill = [
      ...drill.filter((c) => c.field !== 'Brick'),
      { field: 'Brick' as const, value: selectedPoint.row.value, label: selectedPoint.geo.name },
    ];
    const base = new URL('./', document.baseURI);
    base.hash = serializeHashState({
      metric,
      line: lines[0] ?? null,
      lines,
      period,
      mainTypes,
      subTypes,
      distributors,
      excludedDistributors,
      territories,
      txTypes,
      brands,
      items,
      drill: nextDrill,
      driverLevel,
      showReturns,
    });
    return base.href;
  }, [
    selectedPoint,
    reportHref,
    drill,
    metric,
    lines,
    period,
    mainTypes,
    subTypes,
    distributors,
    excludedDistributors,
    territories,
    txTypes,
    brands,
    items,
    driverLevel,
    showReturns,
  ]);

  // Mandatory CARTO API key gate
  if (!apiKey) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-100 p-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="glass-panel max-w-md rounded-2xl border border-amber-300/80 p-6 text-center shadow-xl dark:border-amber-700/60">
          <KeyRound className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 text-lg font-extrabold">CARTO API Key Required</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            CARTO requires an API key for all vector basemap styles. Set{' '}
            <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
              VITE_CARTO_API_KEY
            </code>{' '}
            in <code className="font-mono text-[11px]">app/.env.local</code> (or your deployment
            environment variables) and rebuild.
          </p>
          <a
            href={reportHref}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
          >
            Back to Growth Report
          </a>
        </div>
      </div>
    );
  }

  const popupRowId = selectedPoint ? `map:Brick:${selectedPoint.row.value}` : '';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-200 dark:bg-slate-950">
      {/* Map canvas */}
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Minimal inline CSS for MapLibre popups (scoped to map view) */}
      <style>{`
        .sga-map-hover-popup .maplibregl-popup-content {
          background: rgba(15, 23, 42, 0.94);
          color: #fff;
          border-radius: 8px;
          padding: 6px 10px;
          font-size: 11.5px;
          line-height: 1.35;
          box-shadow: 0 8px 20px rgba(15, 23, 42, 0.3);
          pointer-events: none;
        }
        .sga-map-hover-popup .maplibregl-popup-tip {
          border-top-color: rgba(15, 23, 42, 0.94);
        }
        .sga-map-detail-popup .maplibregl-popup-content {
          padding: 0;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 14px 36px rgba(15, 23, 42, 0.28);
          background: transparent;
        }
        .sga-map-detail-popup .maplibregl-popup-tip {
          border-top-color: ${isDark ? '#0f172a' : '#ffffff'};
        }
        .maplibregl-ctrl-top-left { top: 12px; left: 12px; }
        .maplibregl-ctrl-bottom-left { bottom: 10px; left: 12px; }
        @media (max-width: 639px) {
          .maplibregl-ctrl-bottom-left { bottom: 72px; left: 10px; }
        }
      `}</style>

      {/* Loading / Error overlays */}
      {(loading || (!catalog && !catalogError)) && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-slate-900/20 backdrop-blur-[2px]">
          <div className="glass-panel flex items-center gap-2.5 rounded-xl border border-slate-200/80 px-4 py-2.5 text-xs font-bold shadow-lg dark:border-slate-700">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            <span>Loading sales data & brick coordinates…</span>
          </div>
        </div>
      )}

      {(error || catalogError) && (
        <div className="fixed left-1/2 top-4 z-50 w-[92vw] max-w-md -translate-x-1/2 rounded-xl border border-rose-400/70 bg-rose-50 px-4 py-3 text-xs text-rose-900 shadow-xl dark:border-rose-700 dark:bg-rose-950/90 dark:text-rose-100">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            <div>
              <div className="font-bold">Map Data Error</div>
              <div className="mt-0.5">{error?.message ?? catalogError}</div>
            </div>
          </div>
        </div>
      )}

      {/* Legend */}
      <MapLegend
        mode={mode}
        metric={metric}
        maxSizeMetric={featureData.maxSizeMetric}
        hiddenOnMobile={panelOpen}
      />

      {/* Responsive Side Panel (desktop) / Bottom Sheet (mobile) */}
      <MapControlPanel
        catalog={catalog}
        reconciled={reconciled}
        mode={mode}
        onModeChange={setMode}
        showBubbles={showBubbles}
        showClusters={showClusters}
        showHeat={showHeat}
        onToggleBubbles={() => {
          setShowBubbles((v) => {
            const next = !v;
            if (next) setShowClusters(false);
            return next;
          });
        }}
        onToggleClusters={() => {
          setShowClusters((v) => {
            const next = !v;
            if (next) setShowBubbles(false);
            return next;
          });
        }}
        onToggleHeat={() => setShowHeat((v) => !v)}
        basemap={basemap}
        onBasemapChange={setBasemap}
        regionFilter={regionFilter}
        govFilter={govFilter}
        territoryFilter={territoryFilter}
        onRegionFilterChange={handleRegionFilterChange}
        onGovFilterChange={handleGovFilterChange}
        onTerritoryFilterChange={setTerritoryFilter}
        onResetAll={handleResetAll}
        onExportCsv={handleExportCsv}
        panelOpen={panelOpen}
        onTogglePanel={() => setPanelOpen((o) => !o)}
        reportHref={reportHref}
      />

      {/* React portal for active brick popup */}
      {selectedPoint &&
        popupHostRef.current &&
        createPortal(
          <BrickPopupCard
            point={selectedPoint}
            mode={mode}
            metric={metric}
            itemsEntry={itemsByRow[popupRowId]}
            onRequestItems={() =>
              void fetchItems(popupRowId, { level: 'brick', value: selectedPoint.row.value })
            }
            onClose={() => {
              setSelectedPoint(null);
              setPopupLngLat(null);
            }}
            reportUrl={selectedBrickReportUrl}
          />,
          popupHostRef.current,
        )}
    </div>
  );
};
