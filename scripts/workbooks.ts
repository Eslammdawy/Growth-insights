import { basename } from 'node:path';
import {
  ColumnarBuilder,
  DataError,
  Dataset,
  canonicalHeader,
  numCol,
} from '../src/lib/columnar';
import { REQUIRED_COLUMNS } from '../src/lib/config';
import {
  SheetScanner,
  findFirstSheet,
  parseSharedStrings,
  readZipDirectory,
  streamZipText,
} from '../src/lib/parse';
import { fileSource } from './node-source';

export const DEFAULT_INPUTS = [
  '../HPG Sales_SalesPerDistributor Py 2025.xlsx',
  '../HPG Sales_SalesPerDistributor Cy 2026 Sem 1.xlsx',
  '../HPG Sales_SalesPerDistributor Cy 2026.xlsx',
];
export const DEFAULT_OUTPUT = 'public/data/sales.json.gz';

export interface FileSpan {
  name: string;
  start: number;
  end: number;
}

/** Returns any YYYYMM periods that appear in more than one input workbook span. */
export function findOverlappingPeriods(
  ds: Dataset,
  fileSpans: FileSpan[],
): { period: number; files: string[] }[] {
  const dates = numCol(ds, 'Date').values;
  const periodFiles = new Map<number, string[]>();

  for (const span of fileSpans) {
    const seen = new Set<number>();
    for (let i = span.start; i < span.end; i++) {
      const d = dates[i];
      if (!Number.isFinite(d) || seen.has(d)) continue;
      seen.add(d);
      let files = periodFiles.get(d);
      if (!files) periodFiles.set(d, (files = []));
      files.push(span.name);
    }
  }

  return [...periodFiles.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([period, files]) => ({ period, files }))
    .sort((a, b) => a.period - b.period);
}

/**
 * Streams one or more .xlsx workbooks into a raw columnar Dataset filtered to REQUIRED_COLUMNS.
 */
export async function readWorkbooks(inputs: string[]): Promise<Dataset> {
  const targetColumns = [...REQUIRED_COLUMNS];
  const builder = new ColumnarBuilder(targetColumns);
  const fileSpans: FileSpan[] = [];
  let totalRows = 0;

  for (let fIdx = 0; fIdx < inputs.length; fIdx++) {
    const input = inputs[fIdx];
    const name = basename(input);
    console.log(`[${fIdx + 1}/${inputs.length}] Reading ${name}...`);
    const tFile0 = Date.now();
    const src = await fileSource(input);
    try {
      const entries = await readZipDirectory(src);
      const sheetPath = await findFirstSheet(src, entries);
      const sheetEntry = entries.get(sheetPath)!;
      const sstEntry = entries.get('xl/sharedStrings.xml');

      let sst: string[] = [];
      if (sstEntry) {
        console.log(`  Parsing shared strings...`);
        sst = await parseSharedStrings(streamZipText(src, sstEntry));
        console.log(`  Loaded ${sst.length.toLocaleString('en-US')} shared strings`);
      }

      let colMap: number[] | null = null;
      let fileRows = 0;
      let lastReport = Date.now();

      const scanner = new SheetScanner(sst, (cells) => {
        if (!colMap) {
          const fileHeaders = cells.map((c) => canonicalHeader(c ?? ''));
          const missing = REQUIRED_COLUMNS.filter((req) => !fileHeaders.includes(req));
          if (missing.length) {
            throw new DataError(
              'missing-columns',
              `File "${name}" is missing required column(s): ${missing.join(', ')}`,
            );
          }
          colMap = targetColumns.map((target) => fileHeaders.indexOf(target));
          return;
        }

        const row = new Array(targetColumns.length);
        for (let j = 0; j < targetColumns.length; j++) {
          const srcIdx = colMap[j];
          row[j] = srcIdx >= 0 && srcIdx < cells.length ? cells[srcIdx] : undefined;
        }
        builder.addRow(row);
        fileRows++;

        const now = Date.now();
        if (now - lastReport > 2000) {
          lastReport = now;
          process.stdout.write(`  Processed ${fileRows.toLocaleString('en-US')} rows...\r`);
        }
      });

      for await (const chunk of streamZipText(src, sheetEntry)) {
        scanner.push(chunk);
      }
      scanner.end();
      console.log(
        `  Finished ${name}: ${fileRows.toLocaleString('en-US')} rows in ${((Date.now() - tFile0) / 1000).toFixed(1)}s`,
      );
      fileSpans.push({ name, start: totalRows, end: totalRows + fileRows });
      totalRows += fileRows;
    } finally {
      await src.close();
    }
  }

  const ds = builder.finish();
  const overlaps = findOverlappingPeriods(ds, fileSpans);
  if (overlaps.length > 0) {
    console.warn(
      `\n[WARN] Overlapping YYYYMM period(s) detected across input workbooks (${overlaps.length}):`,
    );
    for (const o of overlaps) {
      console.warn(`  - ${o.period}: ${o.files.join(', ')}`);
    }
    console.warn('Proceeding with conversion — verify rows are not double-counted.\n');
  }

  return ds;
}
