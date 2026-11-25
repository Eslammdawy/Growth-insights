import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import {
  AnalysisQuery,
  analyze,
  buildMeta,
  normTx,
  prepare,
  sumRows,
} from '../src/lib/aggregate';
import {
  Dataset,
  decodeDataset,
  numCol,
  strCol,
  validateDataset,
} from '../src/lib/columnar';
import {
  EXCLUDED_DISTRIBUTORS,
  TX_TYPES,
  UNASSIGNED_CHAIN_LABEL,
  UNASSIGNED_LABEL,
} from '../src/lib/config';
import { Sums, emptySums } from '../src/lib/metrics';
import { defaultSelection } from '../src/lib/periods';

export type CheckStatus = 'PASS' | 'FAIL' | 'INFO';

export interface CheckLine {
  section: string;
  name: string;
  status: CheckStatus;
  values?: Record<string, number>;
  maxDiff?: number;
  note?: string;
}

export interface TotalsReport {
  ok: boolean;
  lines: CheckLine[];
}

export function totalsByYearAndType(ds: Dataset) {
  const date = numCol(ds, 'Date').values;
  const q = numCol(ds, 'Quantity').values;
  const v = numCol(ds, 'Value').values;
  const tt = strCol(ds, 'TransactionType');
  const out = new Map<string, { year: number; type: string; rows: number; qty: number; value: number }>();
  for (let i = 0; i < ds.rowCount; i++) {
    const year = Math.floor(date[i] / 100);
    const type = tt.dict[tt.codes[i]];
    const k = `${year}|${type}`;
    let e = out.get(k);
    if (!e) out.set(k, (e = { year, type, rows: 0, qty: 0, value: 0 }));
    e.rows++;
    e.qty += q[i] || 0;
    e.value += v[i] || 0;
  }
  return [...out.values()].sort((a, b) => a.year - b.year || a.type.localeCompare(b.type));
}

/** Loads a `.json` or `.json.gz` dataset from disk and validates its schema. */
export async function loadJsonDataset(path: string): Promise<Dataset> {
  const buf = await readFile(path);
  const isGz = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const text = (isGz ? gunzipSync(buf) : buf).toString('utf-8');
  const ds = decodeDataset(JSON.parse(text));
  validateDataset(ds);
  return ds;
}

interface Bucket {
  rows: number;
  qty: number;
  value: number;
}

interface YearSummary {
  sales: Bucket;
  returns: Bucket;
  excluded: Bucket;
}

function emptyBucket(): Bucket {
  return { rows: 0, qty: 0, value: 0 };
}

function summarizeRawByYear(ds: Dataset): Map<number, YearSummary> {
  const date = numCol(ds, 'Date').values;
  const q = numCol(ds, 'Quantity').values;
  const v = numCol(ds, 'Value').values;
  const tt = strCol(ds, 'TransactionType');
  const txKind = tt.dict.map((s) => normTx(s));
  const map = new Map<number, YearSummary>();

  const getYear = (y: number): YearSummary => {
    let entry = map.get(y);
    if (!entry) {
      entry = { sales: emptyBucket(), returns: emptyBucket(), excluded: emptyBucket() };
      map.set(y, entry);
    }
    return entry;
  };

  for (let i = 0; i < ds.rowCount; i++) {
    const y = Math.floor(date[i] / 100);
    const kind = txKind[tt.codes[i]];
    const ys = getYear(y);
    const b = kind === 'Sales' ? ys.sales : kind === 'Return Sales' ? ys.returns : ys.excluded;
    b.rows++;
    b.qty += q[i] || 0;
    b.value += v[i] || 0;
  }
  return map;
}

function addBuckets(a: Bucket, b: Bucket): Bucket {
  return { rows: a.rows + b.rows, qty: a.qty + b.qty, value: a.value + b.value };
}

function addSums(a: Sums, b: Sums): Sums {
  return {
    pyQ: a.pyQ + b.pyQ,
    pyV: a.pyV + b.pyV,
    cyQ: a.cyQ + b.cyQ,
    cyV: a.cyV + b.cyV,
  };
}

function sumsValues(s: Sums): Record<string, number> {
  return {
    'PY Value': s.pyV,
    'CY Value': s.cyV,
    'PY Qty': s.pyQ,
    'CY Qty': s.cyQ,
  };
}

function engineTol(expected: number): number {
  return Math.max(0.005, Math.abs(expected) * 1e-9);
}

function compareSums(actual: Sums, expected: Sums): { ok: boolean; maxDiff: number; badMetrics: string[] } {
  const pairs: [string, number, number][] = [
    ['pyQ', actual.pyQ, expected.pyQ],
    ['pyV', actual.pyV, expected.pyV],
    ['cyQ', actual.cyQ, expected.cyQ],
    ['cyV', actual.cyV, expected.cyV],
  ];
  let maxDiff = 0;
  const badMetrics: string[] = [];
  for (const [label, a, e] of pairs) {
    const diff = Math.abs(a - e);
    if (diff > maxDiff) maxDiff = diff;
    if (diff > engineTol(e)) badMetrics.push(`${label} diff=${diff.toFixed(4)}`);
  }
  return { ok: badMetrics.length === 0, maxDiff, badMetrics };
}

function isNamedChainValue(v: string): boolean {
  return Boolean(v && v.trim() !== '' && v !== UNASSIGNED_LABEL && v !== UNASSIGNED_CHAIN_LABEL);
}

/**
 * Reconciles totals across:
 *   A) Source workbooks vs converted JSON
 *   B) Converted JSON vs dashboard engine (full year, LFL off)
 *   C) Dashboard KPI total vs every level & breakdown (both Full year LFL off and Default LFL on)
 */
export function checkTotals(source: Dataset, json: Dataset): TotalsReport {
  const lines: CheckLine[] = [];

  // ---------------------------------------------------------------------------
  // Section A: Source workbooks vs JSON
  // ---------------------------------------------------------------------------
  const secA = 'A. Source workbooks vs JSON';
  const srcYears = summarizeRawByYear(source);
  const jsonYears = summarizeRawByYear(json);
  const allYears = [...new Set([...srcYears.keys(), ...jsonYears.keys()])].sort((a, b) => a - b);

  for (const year of allYears) {
    const sY = srcYears.get(year) ?? { sales: emptyBucket(), returns: emptyBucket(), excluded: emptyBucket() };
    const jY = jsonYears.get(year) ?? { sales: emptyBucket(), returns: emptyBucket(), excluded: emptyBucket() };

    const checkBucket = (label: string, s: Bucket, j: Bucket) => {
      const maxRows = Math.max(s.rows, j.rows);
      const tol = maxRows * 5e-5 + 0.005;
      const qDiff = Math.abs(j.qty - s.qty);
      const vDiff = Math.abs(j.value - s.value);
      const maxDiff = Math.max(qDiff, vDiff);
      const rowMatch = s.rows === j.rows;
      const pass = rowMatch && qDiff <= tol && vDiff <= tol;
      const notes: string[] = [`rows=${j.rows.toLocaleString('en-US')}`];
      if (!rowMatch) notes.push(`row mismatch: src=${s.rows} json=${j.rows}`);
      if (qDiff > tol) notes.push(`qty diff=${qDiff.toFixed(4)} > tol=${tol.toFixed(4)}`);
      if (vDiff > tol) notes.push(`val diff=${vDiff.toFixed(4)} > tol=${tol.toFixed(4)}`);
      lines.push({
        section: secA,
        name: `${year} ${label}`,
        status: pass ? 'PASS' : 'FAIL',
        values: {
          'Source Value': s.value,
          'JSON Value': j.value,
          'Source Qty': s.qty,
          'JSON Qty': j.qty,
        },
        maxDiff,
        note: notes.join('; '),
      });
    };

    if (sY.sales.rows > 0 || jY.sales.rows > 0) {
      checkBucket('Sales', sY.sales, jY.sales);
    }
    if (sY.returns.rows > 0 || jY.returns.rows > 0) {
      checkBucket('Return Sales', sY.returns, jY.returns);
    }

    const sNet = addBuckets(sY.sales, sY.returns);
    const jNet = addBuckets(jY.sales, jY.returns);
    checkBucket('Net (Sales + Return Sales)', sNet, jNet);

    if (sY.excluded.rows > 0 || jY.excluded.rows > 0) {
      lines.push({
        section: secA,
        name: `${year} Bonus / Return Bonus / Other`,
        status: 'INFO',
        values: {
          'Source Value': sY.excluded.value,
          'JSON Value': jY.excluded.value,
          'Source Qty': sY.excluded.qty,
          'JSON Qty': jY.excluded.qty,
        },
        note: `rows=${sY.excluded.rows.toLocaleString('en-US')}; excluded by converter`,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Section B: JSON vs Dashboard Engine
  // ---------------------------------------------------------------------------
  const secB = 'B. JSON vs Dashboard Engine';
  const meta = buildMeta(json);
  const cyYear = meta.availability.years[meta.availability.years.length - 1];
  const pyYear = cyYear - 1;

  for (const year of allYears) {
    if (year !== pyYear && year !== cyYear) {
      const jY = jsonYears.get(year);
      if (jY) {
        const net = addBuckets(jY.sales, jY.returns);
        lines.push({
          section: secB,
          name: `Other year ${year} Net`,
          status: 'INFO',
          values: { Value: net.value, Qty: net.qty },
          note: `rows=${net.rows.toLocaleString('en-US')}; not part of the dashboard comparison`,
        });
      }
    }
  }

  // Identify rows excluded by prepare(json) (e.g. items with no Line -> p.tx[i] === 0)
  const p = prepare(json);
  const jsonDate = numCol(json, 'Date').values;
  const jsonQty = numCol(json, 'Quantity').values;
  const jsonVal = numCol(json, 'Value').values;
  const jsonTx = strCol(json, 'TransactionType');
  const rawTxNorm = jsonTx.dict.map((s) => normTx(s));

  const exclByYear = new Map<number, { sales: Bucket; returns: Bucket }>();
  const getExcl = (y: number) => {
    let e = exclByYear.get(y);
    if (!e) {
      e = { sales: emptyBucket(), returns: emptyBucket() };
      exclByYear.set(y, e);
    }
    return e;
  };
  for (let i = 0; i < json.rowCount; i++) {
    const nt = rawTxNorm[jsonTx.codes[i]];
    if (nt !== null && p.tx[i] === 0) {
      const y = Math.floor(jsonDate[i] / 100);
      const b = nt === 'Sales' ? getExcl(y).sales : getExcl(y).returns;
      b.rows++;
      b.qty += jsonQty[i] || 0;
      b.value += jsonVal[i] || 0;
    }
  }

  const pyExclSales = exclByYear.get(pyYear)?.sales ?? emptyBucket();
  const pyExclRet = exclByYear.get(pyYear)?.returns ?? emptyBucket();
  const cyExclSales = exclByYear.get(cyYear)?.sales ?? emptyBucket();
  const cyExclRet = exclByYear.get(cyYear)?.returns ?? emptyBucket();
  const pyExclNet = addBuckets(pyExclSales, pyExclRet);
  const cyExclNet = addBuckets(cyExclSales, cyExclRet);

  lines.push({
    section: secB,
    name: 'Engine-excluded rows (no Line)',
    status: 'INFO',
    values: {
      'PY Value': pyExclNet.value,
      'CY Value': cyExclNet.value,
      'PY Qty': pyExclNet.qty,
      'CY Qty': cyExclNet.qty,
    },
    note: `PY rows=${pyExclNet.rows.toLocaleString('en-US')} (Sales=${pyExclSales.rows}, Ret=${pyExclRet.rows}); CY rows=${cyExclNet.rows.toLocaleString('en-US')} (Sales=${cyExclSales.rows}, Ret=${cyExclRet.rows})`,
  });

  const fullYearQuery: AnalysisQuery = {
    period: { cyYear, pyYear, quarter: null, month: null, likeForLike: false },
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
  };
  const fullRes = analyze(json, fullYearQuery);

  const jPy = jsonYears.get(pyYear) ?? { sales: emptyBucket(), returns: emptyBucket(), excluded: emptyBucket() };
  const jCy = jsonYears.get(cyYear) ?? { sales: emptyBucket(), returns: emptyBucket(), excluded: emptyBucket() };
  const jPyNet = addBuckets(jPy.sales, jPy.returns);
  const jCyNet = addBuckets(jCy.sales, jCy.returns);

  const engineNetPlusExcl: Sums = {
    pyQ: fullRes.totals.pyQ + pyExclNet.qty,
    pyV: fullRes.totals.pyV + pyExclNet.value,
    cyQ: fullRes.totals.cyQ + cyExclNet.qty,
    cyV: fullRes.totals.cyV + cyExclNet.value,
  };
  const jsonNetExpected: Sums = {
    pyQ: jPyNet.qty,
    pyV: jPyNet.value,
    cyQ: jCyNet.qty,
    cyV: jCyNet.value,
  };
  const netCmp = compareSums(engineNetPlusExcl, jsonNetExpected);
  lines.push({
    section: secB,
    name: `Engine Net + excluded == JSON Net (${pyYear}/${cyYear})`,
    status: netCmp.ok ? 'PASS' : 'FAIL',
    values: sumsValues(engineNetPlusExcl),
    maxDiff: netCmp.maxDiff,
    note: netCmp.ok
      ? `Engine KPI CY V=${fullRes.totals.cyV.toFixed(2)}, PY V=${fullRes.totals.pyV.toFixed(2)}`
      : netCmp.badMetrics.join('; '),
  });

  const engineGrossPlusExcl: Sums = {
    pyQ: fullRes.grossTotals.pyQ + pyExclSales.qty,
    pyV: fullRes.grossTotals.pyV + pyExclSales.value,
    cyQ: fullRes.grossTotals.cyQ + cyExclSales.qty,
    cyV: fullRes.grossTotals.cyV + cyExclSales.value,
  };
  const jsonGrossExpected: Sums = {
    pyQ: jPy.sales.qty,
    pyV: jPy.sales.value,
    cyQ: jCy.sales.qty,
    cyV: jCy.sales.value,
  };
  const grossCmp = compareSums(engineGrossPlusExcl, jsonGrossExpected);
  lines.push({
    section: secB,
    name: `Engine Gross + excluded == JSON Sales (${pyYear}/${cyYear})`,
    status: grossCmp.ok ? 'PASS' : 'FAIL',
    values: sumsValues(engineGrossPlusExcl),
    maxDiff: grossCmp.maxDiff,
    note: grossCmp.ok
      ? `Engine Gross CY V=${fullRes.grossTotals.cyV.toFixed(2)}, PY V=${fullRes.grossTotals.pyV.toFixed(2)}`
      : grossCmp.badMetrics.join('; '),
  });

  // ---------------------------------------------------------------------------
  // Section C: Level Reconciliation (2 scenarios)
  // ---------------------------------------------------------------------------
  const excludedDistSet = new Set(EXCLUDED_DISTRIBUTORS.map((d) => d.trim().toLowerCase()));
  const excludedDistNames = meta.distributors.filter((d) => excludedDistSet.has(d.trim().toLowerCase()));

  const scenarios: { label: string; query: AnalysisQuery }[] = [
    { label: 'Full year (LFL off)', query: fullYearQuery },
    {
      label: 'Dashboard default (LFL on)',
      query: {
        ...fullYearQuery,
        period: defaultSelection(meta.availability),
      },
    },
  ];

  for (const { label, query } of scenarios) {
    const section = `C. Level Reconciliation — ${label} [${query.period.likeForLike ? 'LFL ON' : 'LFL OFF'}]`;
    const res = analyze(json, query);
    const T = res.totals;

    lines.push({
      section,
      name: `KPI Portfolio Total (${res.period.pyLabel} vs ${res.period.cyLabel})`,
      status: 'INFO',
      values: sumsValues(T),
      note: `matchedRows=${res.matchedRows.toLocaleString('en-US')}`,
    });

    const addLevelCheck = (name: string, actual: Sums, expected: Sums = T, note?: string) => {
      const cmp = compareSums(actual, expected);
      lines.push({
        section,
        name,
        status: cmp.ok ? 'PASS' : 'FAIL',
        values: sumsValues(actual),
        maxDiff: cmp.maxDiff,
        note: cmp.ok ? note : cmp.badMetrics.join('; '),
      });
    };

    // 1. SubType Σ == T
    addLevelCheck('1. SubType Σ == KPI Total', sumRows(res.levels.subtype), T);

    // 2. For each SubType row with children: Σ children == row.sums
    const expandableRows = res.levels.subtype.filter((r) => r.children !== undefined);
    for (const parent of expandableRows) {
      const childSum = sumRows(parent.children!);
      addLevelCheck(
        `2. SubType "${parent.label}" children Σ == parent`,
        childSum,
        parent.sums,
        `${parent.children!.length} children`,
      );
    }

    // 3. Chains level Σ == named Chain children of SubType "Chain"
    const chainSubRow = res.levels.subtype.find((r) => r.value === 'Chain');
    const chainChildren = chainSubRow?.children ?? [];
    const namedChainChildren = chainChildren.filter((ch) => isNamedChainValue(ch.value));
    const unassignedChainChildren = chainChildren.filter((ch) => !isNamedChainValue(ch.value));
    const namedChainSum = sumRows(namedChainChildren);
    const chainsLevelSum = sumRows(res.levels.chain);
    addLevelCheck(
      '3. Chains level Σ == SubType(Chain) named children',
      chainsLevelSum,
      namedChainSum,
      `${res.levels.chain.length} named chains`,
    );

    const unassignedChainSum = sumRows(unassignedChainChildren);
    lines.push({
      section,
      name: '   [INFO] SubType(Chain) unassigned/independent gap',
      status: 'INFO',
      values: sumsValues(unassignedChainSum),
      note: `${unassignedChainChildren.length} unassigned child bucket(s) not in Chains table`,
    });

    // 4. Distributor Σ + excluded distributors == T
    const exclTotals =
      excludedDistNames.length > 0
        ? analyze(json, { ...query, distributors: excludedDistNames }).totals
        : emptySums();
    const distDisplayedSum = sumRows(res.levels.distributor);
    const distReconciled = addSums(distDisplayedSum, exclTotals);
    addLevelCheck(
      '4. Distributor Σ + excluded == KPI Total',
      distReconciled,
      T,
      `${res.levels.distributor.length} shown; displayed CY V=${distDisplayedSum.cyV.toFixed(2)}`,
    );
    lines.push({
      section,
      name: `   [INFO] Excluded distributor(s) (${excludedDistNames.join(', ') || 'none'})`,
      status: 'INFO',
      values: sumsValues(exclTotals),
      note: 'Excluded from Distributor table (already represented in SubType/Chains)',
    });

    // 5..10. Remaining levels == T
    addLevelCheck('5. Territory Σ == KPI Total', sumRows(res.levels.territory), T);
    addLevelCheck('6. Brick Σ == KPI Total', sumRows(res.levels.brick), T);
    addLevelCheck('7. Customer Σ == KPI Total', sumRows(res.levels.customer), T);
    addLevelCheck('8. Line Σ == KPI Total', res.linesTotal, T);
    addLevelCheck('9. Item Σ == KPI Total', sumRows(res.insights.byLevel.item), T);
    addLevelCheck('10. Month Σ == KPI Total', sumRows(res.months), T);
  }

  return {
    ok: lines.every((l) => l.status !== 'FAIL'),
    lines,
  };
}

function fmtNum(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function padL(s: string, w: number): string {
  return s.length >= w ? s : ' '.repeat(w - s.length) + s;
}

function padR(s: string, w: number): string {
  return s.length >= w ? s : s + ' '.repeat(w - s.length);
}

export function printReport(r: TotalsReport): void {
  console.log('\n=== Totals check: Source → JSON → Dashboard levels ===');

  const sections: string[] = [];
  for (const line of r.lines) {
    if (!sections.includes(line.section)) sections.push(line.section);
  }

  for (const section of sections) {
    const secLines = r.lines.filter((l) => l.section === section);
    console.log(`\n--- ${section} ---`);

    const isSourceSection = secLines.some(
      (l) => l.values && ('Source Value' in l.values || 'JSON Value' in l.values),
    );
    const cols = isSourceSection
      ? ['Source Value', 'JSON Value', 'Source Qty', 'JSON Qty']
      : ['PY Value', 'CY Value', 'PY Qty', 'CY Qty'];

    const nameW = Math.max(36, ...secLines.map((l) => l.name.length));
    const colW = 18;
    const diffW = 12;

    const header = [
      padR('Check', nameW),
      ...cols.map((c) => padL(c, colW)),
      padL('max |diff|', diffW),
      'Status',
    ].join('  ');
    console.log(header);
    console.log('-'.repeat(header.length));

    for (const l of secLines) {
      const vals = cols.map((c) => {
        if (l.values && c in l.values) return fmtNum(l.values[c]);
        if (l.values && c === 'PY Value' && 'Value' in l.values) return fmtNum(l.values['Value']);
        if (l.values && c === 'PY Qty' && 'Qty' in l.values) return fmtNum(l.values['Qty']);
        return '—';
      });
      const diffStr = l.maxDiff !== undefined ? fmtNum(l.maxDiff) : '—';
      const rowStr = [
        padR(l.name, nameW),
        ...vals.map((v) => padL(v, colW)),
        padL(diffStr, diffW),
        padR(l.status, 6),
      ].join('  ');
      console.log(l.note ? `${rowStr}  (${l.note})` : rowStr);
    }
  }

  const checks = r.lines.filter((l) => l.status !== 'INFO');
  const failed = checks.filter((l) => l.status === 'FAIL');
  console.log('');
  if (failed.length === 0) {
    console.log(`RESULT: PASS (${checks.length} checks)`);
  } else {
    console.log(`RESULT: FAIL (${failed.length} of ${checks.length} checks failed)`);
    for (const f of failed) {
      console.log(`  FAIL: [${f.section}] ${f.name}${f.note ? ` — ${f.note}` : ''}`);
    }
  }
}
