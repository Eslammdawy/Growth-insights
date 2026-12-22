/**
 * Geographic catalog types and loader for Egyptian sales bricks (`public/data/bricks.json`).
 * Generated from `bricks_mapped.xlsx` by `scripts/convert-bricks.ts` (and automatically by `npm run convert`).
 */

export const BRICKS_DATA_URL = './data/bricks.json';

export interface BrickGeo {
  key: string;
  name: string;
  territory: string;
  region: string;
  gov: string;
  lat: number;
  lon: number;
  coLocated?: boolean;
  coordGroupSize?: number;
}

export interface BricksCatalog {
  version: 1;
  generatedAt: string;
  sourceFile: string;
  regions: string[];
  governorates: string[];
  regionGovs: Record<string, string[]>;
  bricks: BrickGeo[];
}

export function normalizeBrickKey(name: string): string {
  return String(name ?? '').trim().toLowerCase();
}

export function coordKeyOf(lat: number, lon: number): string {
  return `${lat.toFixed(6)},${lon.toFixed(6)}`;
}

export function buildBrickLookup(catalog: BricksCatalog): Map<string, BrickGeo> {
  const map = new Map<string, BrickGeo>();
  for (const brick of catalog.bricks) {
    if (!map.has(brick.key)) {
      map.set(brick.key, brick);
    }
  }
  return map;
}

export function isValidBricksCatalog(value: unknown): value is BricksCatalog {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.version === 1 &&
    Array.isArray(obj.regions) &&
    Array.isArray(obj.governorates) &&
    Boolean(obj.regionGovs && typeof obj.regionGovs === 'object') &&
    Array.isArray(obj.bricks)
  );
}

export async function loadBricksCatalog(url: string = BRICKS_DATA_URL): Promise<BricksCatalog> {
  const base =
    typeof document !== 'undefined' && document.baseURI
      ? document.baseURI
      : typeof window !== 'undefined'
        ? window.location.href
        : undefined;
  const resolvedUrl = base && !/^https?:\/\//i.test(url) ? new URL(url, base).href : url;
  const resp = await fetch(resolvedUrl);
  if (!resp.ok) {
    throw new Error(
      `Could not fetch bricks coordinates (${resp.status}). Run "npm run convert-bricks" first to generate public/data/bricks.json.`,
    );
  }
  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error(
      `Could not load bricks catalog from "${resolvedUrl}": server returned HTML instead of JSON.`,
    );
  }
  const parsed: unknown = await resp.json();
  if (!isValidBricksCatalog(parsed)) {
    throw new Error(`Invalid bricks catalog format in "${resolvedUrl}".`);
  }
  return parsed;
}
