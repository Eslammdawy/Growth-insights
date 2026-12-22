/**
 * CARTO hosted vector basemap helpers for MapLibre GL JS.
 *
 * - CARTO requires an API key for all basemap requests (including vector styles), so there is
 *   intentionally NO keyless CARTO fallback.
 * - Always loads CARTO's hosted style URLs directly (never a copied style.json) and discovers
 *   label insert position / fonts dynamically from the loaded style without hardcoding layer IDs.
 */

export type BasemapKey = 'light' | 'street' | 'dark';

export const BASEMAP_LABEL: Record<BasemapKey, string> = {
  light: 'Light',
  street: 'Street',
  dark: 'Dark',
};

const CARTO_STYLE_SLUGS: Record<BasemapKey, string> = {
  light: 'positron-gl-style',
  street: 'voyager-gl-style',
  dark: 'dark-matter-gl-style',
};

export function getCartoApiKey(): string | null {
  const raw = import.meta.env?.VITE_CARTO_API_KEY;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getCartoStyleUrl(basemap: BasemapKey, apiKey: string): string {
  const slug = CARTO_STYLE_SLUGS[basemap];
  return `https://basemaps.cartocdn.com/gl/${slug}/style.json?key=${encodeURIComponent(apiKey)}`;
}

export function appendCartoKeyIfNeeded(url: string, apiKey: string): string {
  try {
    const parsed = new URL(url);
    if (
      (parsed.hostname === 'cartocdn.com' || parsed.hostname.endsWith('.cartocdn.com')) &&
      !parsed.searchParams.has('key')
    ) {
      parsed.searchParams.set('key', apiKey);
      return parsed.toString();
    }
  } catch {
    // Non-absolute or invalid URL; leave unchanged
  }
  return url;
}

export function createCartoTransformRequest(apiKey: string) {
  return (url: string) => ({
    url: appendCartoKeyIfNeeded(url, apiKey),
  });
}

export interface StyleLayerLike {
  id?: string;
  type: string;
  layout?: Record<string, unknown>;
}

/**
 * Dynamically finds the first symbol layer displaying text labels so the heatmap layer
 * can be inserted cleanly underneath place labels without depending on internal CARTO layer IDs.
 */
export function findFirstLabelLayerId(
  layers: readonly StyleLayerLike[] | undefined,
): string | undefined {
  if (!layers) return undefined;
  for (const layer of layers) {
    if (layer.type === 'symbol' && layer.id && layer.layout?.['text-field']) {
      return layer.id;
    }
  }
  return undefined;
}

/**
 * Picks an existing `text-font` array from the loaded style's symbol layers so cluster/badge
 * symbols use glyphs hosted by the active basemap instead of hardcoded font assumptions.
 */
export function pickClusterTextFont(
  layers: readonly StyleLayerLike[] | undefined,
): string[] | undefined {
  if (!layers) return undefined;
  for (const layer of layers) {
    if (layer.type !== 'symbol') continue;
    const tf = layer.layout?.['text-font'];
    if (Array.isArray(tf) && tf.length > 0 && tf.every((f) => typeof f === 'string')) {
      return tf as string[];
    }
  }
  return undefined;
}

export function getRtlPluginUrl(): string {
  const base =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof window !== 'undefined'
        ? window.location.href
        : 'http://localhost/';
  return new URL('map/mapbox-gl-rtl-text.js', base).href;
}
