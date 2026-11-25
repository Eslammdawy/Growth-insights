import { describe, expect, it } from 'vitest';
import sampleRows from '../src/lib/__fixtures__/sample.json';
import edgeRows from '../src/lib/__fixtures__/edge-cases.json';
import { datasetFromRows, decodeDataset, encodeDataset, numCol } from '../src/lib/columnar';
import { optimizeDataset } from './convert';
import { checkTotals } from './totals-check';

function makeCombinedRows(): Record<string, unknown>[] {
  return [
    ...(edgeRows as Record<string, unknown>[]),
    ...(sampleRows as Record<string, unknown>[]),
  ];
}

describe('scripts/totals-check', () => {
  it('passes Source -> JSON -> Engine -> Levels reconciliation on sample + edge-cases fixtures (including Chain & Ezaby)', () => {
    const source = datasetFromRows(makeCombinedRows());
    const json = decodeDataset(JSON.parse(encodeDataset(optimizeDataset(source), { source: 'fixture' })));

    const report = checkTotals(source, json);
    const failed = report.lines.filter((l) => l.status === 'FAIL');
    expect(failed).toEqual([]);
    expect(report.ok).toBe(true);

    // Ensure Chains (3) and Distributor + excluded Ezaby (4) checks both ran and passed
    const chainChecks = report.lines.filter((l) => l.name.startsWith('3. Chains level'));
    const distChecks = report.lines.filter((l) => l.name.startsWith('4. Distributor'));
    const exclInfo = report.lines.filter((l) => l.name.includes('Excluded distributor(s)') && l.name.includes('Ezaby'));
    expect(chainChecks.length).toBe(2);
    expect(chainChecks.every((l) => l.status === 'PASS')).toBe(true);
    expect(distChecks.length).toBe(2);
    expect(distChecks.every((l) => l.status === 'PASS')).toBe(true);
    expect(exclInfo.length).toBe(2);
  });

  it('reconciles Engine-excluded rows (items with no Line) in Section B', () => {
    const base = (edgeRows as Record<string, unknown>[])[0];
    const source = datasetFromRows([
      ...makeCombinedRows(),
      {
        ...base,
        Date: 202507,
        Line: null,
        Brand: 'NoLineBrand',
        Item: 'NoLineItem',
        TransactionType: 'Sales',
        Quantity: 10,
        Value: 500,
      },
    ]);
    const json = decodeDataset(JSON.parse(encodeDataset(optimizeDataset(source), { source: 'fixture-noline' })));

    const report = checkTotals(source, json);
    expect(report.ok).toBe(true);
    const exclLine = report.lines.find((l) => l.name === 'Engine-excluded rows (no Line)');
    expect(exclLine?.values?.['PY Value']).toBeCloseTo(500, 4);
    expect(exclLine?.values?.['PY Qty']).toBeCloseTo(10, 4);
  });

  it('detects tampering in JSON dataset and fails Section A', () => {
    const source = datasetFromRows(makeCombinedRows());
    const json = decodeDataset(JSON.parse(encodeDataset(optimizeDataset(source), { source: 'tampered' })));
    const valCol = numCol(json, 'Value');
    valCol.values[0] += 1000;

    const report = checkTotals(source, json);
    expect(report.ok).toBe(false);
    const failedSectionA = report.lines.filter(
      (l) => l.section === 'A. Source workbooks vs JSON' && l.status === 'FAIL',
    );
    expect(failedSectionA.length).toBeGreaterThan(0);
  });
});
