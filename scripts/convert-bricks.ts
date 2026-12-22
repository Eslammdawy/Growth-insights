/**
 * npm run convert-bricks -- [path/to/bricks_mapped.xlsx] [--out public/data/bricks.json]
 *
 * Converts `bricks_mapped.xlsx` into compact `public/data/bricks.json` preserving exact true
 * coordinates (marking exact overlaps as `coLocated: true` + `coordGroupSize` for click-to-spiderfy).
 * Can also be imported by `scripts/convert.ts` so `npm run convert` refreshes both files together.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import * as XLSX from 'xlsx';
import { BrickGeo, BricksCatalog, coordKeyOf, normalizeBrickKey } from '../src/lib/bricks';
import { strCol } from '../src/lib/columnar';
import { loadJsonDataset } from './totals-check';

export const DEFAULT_BRICKS_INPUT = '../bricks_mapped.xlsx';
export const DEFAULT_BRICKS_OUTPUT = 'public/data/bricks.json';
const DEFAULT_SALES_JSON = 'public/data/sales.json.gz';

const REQUIRED_BRICK_COLUMNS = ['Brick', 'Latitude', 'Longitude'] as const;

export interface ParsedBricksResult {
  catalog: BricksCatalog;
  droppedInvalidCoords: number;
  duplicatesRemoved: number;
  coLocatedGroups: number;
  coLocatedBricks: number;
}

function cleanStr(v: unknown, fallback: string): string {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  return s === '' ? fallback : s;
}

function parseFiniteNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseBricksRows(
  rows: Record<string, unknown>[],
  sourceFile: string,
): ParsedBricksResult {
  if (rows.length === 0) {
    throw new Error(`No brick rows found in "${sourceFile}".`);
  }

  // Validate required columns exist on at least one row
  const keys = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) keys.add(k);
  }
  const missing = REQUIRED_BRICK_COLUMNS.filter((col) => !keys.has(col));
  if (missing.length > 0) {
    throw new Error(
      `Missing required column(s) in "${sourceFile}": ${missing.join(', ')}`,
    );
  }

  const seenKeys = new Set<string>();
  const bricks: BrickGeo[] = [];
  let droppedInvalidCoords = 0;
  let duplicatesRemoved = 0;

  for (const r of rows) {
    const name = cleanStr(r.Brick, '');
    const lat = parseFiniteNum(r.Latitude);
    const lon = parseFiniteNum(r.Longitude);
    if (!name || lat === null || lon === null) {
      droppedInvalidCoords++;
      continue;
    }
    const key = normalizeBrickKey(name);
    if (seenKeys.has(key)) {
      duplicatesRemoved++;
      continue;
    }
    seenKeys.add(key);

    bricks.push({
      key,
      name,
      territory: cleanStr(r.Territory, ''),
      region: cleanStr(r.Region, 'Unknown'),
      gov: cleanStr(r.Governorate, 'Unknown'),
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
    });
  }

  // Sort deterministically by brick name (case-insensitive)
  bricks.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  // Detect exact co-located coordinate groups without modifying true lat/lon
  const byCoord = new Map<string, BrickGeo[]>();
  for (const b of bricks) {
    const ck = coordKeyOf(b.lat, b.lon);
    let grp = byCoord.get(ck);
    if (!grp) {
      grp = [];
      byCoord.set(ck, grp);
    }
    grp.push(b);
  }

  let coLocatedGroups = 0;
  let coLocatedBricks = 0;
  for (const grp of byCoord.values()) {
    if (grp.length > 1) {
      coLocatedGroups++;
      coLocatedBricks += grp.length;
      for (const b of grp) {
        b.coLocated = true;
        b.coordGroupSize = grp.length;
      }
    }
  }

  // Build sorted regions, governorates, and cascading regionGovs map
  const regionSet = new Set<string>();
  const govSet = new Set<string>();
  const regionGovSets = new Map<string, Set<string>>();

  for (const b of bricks) {
    regionSet.add(b.region);
    govSet.add(b.gov);
    let gs = regionGovSets.get(b.region);
    if (!gs) {
      gs = new Set<string>();
      regionGovSets.set(b.region, gs);
    }
    gs.add(b.gov);
  }

  const cmp = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  const regions = [...regionSet].sort(cmp);
  const governorates = [...govSet].sort(cmp);
  const regionGovs: Record<string, string[]> = {};
  for (const reg of regions) {
    regionGovs[reg] = [...(regionGovSets.get(reg) ?? [])].sort(cmp);
  }

  const catalog: BricksCatalog = {
    version: 1,
    generatedAt: new Date().toISOString(),
    sourceFile,
    regions,
    governorates,
    regionGovs,
    bricks,
  };

  return {
    catalog,
    droppedInvalidCoords,
    duplicatesRemoved,
    coLocatedGroups,
    coLocatedBricks,
  };
}

export async function convertBricksWorkbook(
  inputPath: string = DEFAULT_BRICKS_INPUT,
  outputPath: string = DEFAULT_BRICKS_OUTPUT,
  salesBricks?: readonly string[],
): Promise<ParsedBricksResult> {
  const absIn = resolve(inputPath);
  const absOut = resolve(outputPath);

  if (!existsSync(absIn)) {
    throw new Error(`Bricks workbook not found: ${absIn}`);
  }

  const wb = XLSX.read(readFileSync(absIn), { type: 'buffer' });
  const sheetName = wb.SheetNames.includes('Bricks') ? 'Bricks' : wb.SheetNames[0];
  if (!sheetName) {
    throw new Error(`Bricks workbook "${basename(absIn)}" contains no sheets.`);
  }
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });

  const parsed = parseBricksRows(rows, basename(absIn));

  await mkdir(dirname(absOut), { recursive: true });
  await writeFile(absOut, JSON.stringify(parsed.catalog), 'utf8');

  console.log(
    `Wrote ${absOut}: ${parsed.catalog.bricks.length} bricks across ` +
      `${parsed.catalog.regions.length} regions / ${parsed.catalog.governorates.length} governorates ` +
      `(${parsed.coLocatedGroups} co-located group(s), ${parsed.coLocatedBricks} overlapping brick(s)).`,
  );
  if (parsed.droppedInvalidCoords > 0) {
    console.warn(`  [warn] Dropped ${parsed.droppedInvalidCoords} row(s) without valid Brick/Lat/Lon.`);
  }
  if (parsed.duplicatesRemoved > 0) {
    console.warn(`  [warn] Removed ${parsed.duplicatesRemoved} duplicate Brick key(s) (kept first).`);
  }

  if (salesBricks && salesBricks.length > 0) {
    const keySet = new Set(parsed.catalog.bricks.map((b) => b.key));
    const uniqueSales = [...new Set(salesBricks.map((s) => s.trim()).filter(Boolean))];
    const matched = uniqueSales.filter((b) => keySet.has(normalizeBrickKey(b)));
    const unmatched = uniqueSales.filter((b) => !keySet.has(normalizeBrickKey(b))).sort();
    console.log(
      `  Sales brick match: ${matched.length}/${uniqueSales.length} matched` +
        (unmatched.length > 0 ? ` (${unmatched.length} unmatched: ${unmatched.slice(0, 15).join(', ')})` : ''),
    );
  }

  return parsed;
}

function parseCliArgs() {
  const args = process.argv.slice(2);
  let input = DEFAULT_BRICKS_INPUT;
  let output = DEFAULT_BRICKS_OUTPUT;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' || args[i] === '-o') {
      output = args[++i];
    } else if (!args[i].startsWith('-')) {
      input = args[i];
    }
  }
  return { input, output };
}

async function main() {
  const { input, output } = parseCliArgs();
  let salesBricks: string[] | undefined;
  const salesPath = resolve(DEFAULT_SALES_JSON);
  if (existsSync(salesPath)) {
    try {
      const ds = await loadJsonDataset(salesPath);
      salesBricks = strCol(ds, 'Brick').dict.filter(Boolean);
    } catch {
      // Ignore if existing sales.json.gz cannot be read during standalone bricks conversion
    }
  }
  await convertBricksWorkbook(input, output, salesBricks);
}

const isMain = process.argv[1] && /convert-bricks\.(ts|js|mjs)$/.test(process.argv[1]);
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
