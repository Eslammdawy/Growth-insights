import { describe, expect, it } from 'vitest';
import { DatasetMeta, analyze } from './aggregate';
import { datasetFromRows } from './columnar';
import { TX_TYPES } from './config';
import {
  decodeListParam,
  encodeListParam,
  parseHashParams,
  serializeHashState,
  validateHashAgainstMeta,
} from './hashState';
import { defaultSelection } from './periods';

const mockMeta: DatasetMeta = {
  rowCount: 10,
  columns: [],
  availability: { years: [2025, 2026], monthsByYear: { 2025: [7, 8], 2026: [7, 8] } },
  lines: ['Line A', 'Line, One', 'Line \\ Two'],
  mainTypes: ['Private', 'Hospital'],
  subTypes: ['Chain', 'Private', 'Stores'],
  distributors: ['Dist 1', 'Ibn, Sina', 'Ezaby'],
  territories: ['Cairo', 'Alex & Delta'],
  channels: [
    ['Private', 'Chain'],
    ['Private', 'Private'],
    ['Hospital', 'Stores'],
  ],
  products: [
    ['Line A', 'Brand, X', 'Item 100% + A&B=C'],
    ['Line, One', 'Brand Y', 'دواء تجريبي'],
    ['Line \\ Two', 'Brand Z', 'Item Plain'],
  ],
  itemDistributors: [
    ['Item 100% + A&B=C', 'Dist 1'],
    ['Item 100% + A&B=C', 'Ibn, Sina'],
    ['دواء تجريبي', 'Ezaby'],
  ],
  transactionTypes: [{ name: 'Sales', rows: 10, included: true }],
};

describe('hashState encoding, validation, and safety', () => {
  it('round-trips list values containing commas, backslashes, &, %, +, =, and Arabic text', () => {
    const values = ['Alpha, Beta', 'Path\\Name', 'Honey & Lemon 1%+2=3', 'صيدلية النور'];
    const encoded = encodeListParam(values);
    expect(decodeListParam(encoded)).toEqual(values);

    const defPeriod = defaultSelection(mockMeta.availability);
    const hash = serializeHashState({
      metric: 'units',
      lines: ['Line A', 'Line, One', 'Line \\ Two'],
      period: defPeriod,
      mainTypes: ['Private'],
      subTypes: ['Chain'],
      distributors: ['Ibn, Sina'],
      territories: ['Alex & Delta'],
      txTypes: ['Sales'],
      brands: ['Brand, X', 'Brand Y'],
      items: ['Item 100% + A&B=C', 'دواء تجريبي'],
      drill: [{ field: 'Territory', value: 'Alex & Delta', label: 'Alex & Delta' }],
      driverLevel: 'item',
      showReturns: true,
    });

    const parsed = parseHashParams(hash);
    const validated = validateHashAgainstMeta(parsed, mockMeta, defPeriod);
    expect(validated.metric).toBe('units');
    expect(validated.lines).toEqual(['Line A', 'Line, One', 'Line \\ Two']);
    expect(validated.brands).toEqual(['Brand, X', 'Brand Y']);
    expect(validated.items).toEqual(['Item 100% + A&B=C', 'دواء تجريبي']);
    expect(validated.distributors).toEqual(['Ibn, Sina']);
    expect(validated.territories).toEqual(['Alex & Delta']);
    expect(validated.drill).toEqual([
      { field: 'Territory', value: 'Alex & Delta', label: 'Alex & Delta' },
    ]);
    expect(validated.driverLevel).toBe('item');
    expect(validated.showReturns).toBe(true);
  });

  it('remains backwards-compatible with legacy unescaped comma-separated hashes', () => {
    const parsed = parseHashParams(
      '#metric=value&line=Line%20A,Line%20%5C%20Two&mainTypes=Private,Hospital&txTypes=Sales,Sales,Return%20Sales',
    );
    expect(parsed.lines).toEqual(['Line A', 'Line \\ Two']);
    expect(parsed.mainTypes).toEqual(['Private', 'Hospital']);
    expect(parsed.txTypes).toEqual(['Sales', 'Return Sales']);
  });

  it('rejects invalid drill fields including legacy "Customer" and guards analyze()', () => {
    const badDrill = JSON.stringify([
      { field: 'Customer', value: 'C1', label: 'Bad Field' },
      { field: 'SubType', value: 'Chain', label: 'Chain' },
      { field: 'SubType', value: 'DoesNotExist', label: 'Ghost' },
      { field: 'Distributor', value: 'Dist 1', label: 'Dist 1' },
      { field: 'Territory', value: 'Cairo', label: 'Cairo' },
      { field: 'Item', value: 'Unknown Item', label: 'Unknown Item' },
      { field: 'CustomerID', value: '   ', label: 'Blank' },
      { field: 'Chain', value: 'Seif', label: 'Seif' },
    ]);
    const parsed = parseHashParams(`#drill=${encodeURIComponent(badDrill)}`);
    const defPeriod = defaultSelection(mockMeta.availability);
    const validated = validateHashAgainstMeta(parsed, mockMeta, defPeriod);

    expect(validated.drill).toEqual([
      { field: 'SubType', value: 'Chain', label: 'Chain' },
      { field: 'Distributor', value: 'Dist 1', label: 'Dist 1' },
      { field: 'Territory', value: 'Cairo', label: 'Cairo' },
      { field: 'Chain', value: 'Seif', label: 'Seif' },
    ]);

    // Defensive check: even if an invalid drill field reaches analyze(), it does not throw.
    const ds = datasetFromRows([
      {
        Date: 202607,
        Line: 'Line A',
        Brand: 'Brand X',
        Item: 'Item 1',
        MainType: 'Private',
        SubType: 'Chain',
        Brick: 'B1',
        Territory: 'Cairo',
        Chain: 'Seif',
        CustomerID: 'C1',
        CustomerName: 'Cust 1',
        Distributor: 'Dist 1',
        TransactionType: 'Sales',
        Quantity: 10,
        Value: 1000,
      },
    ]);
    const res = analyze(ds, {
      period: defPeriod,
      txTypes: [...TX_TYPES],
      line: null,
      brands: [],
      items: [],
      mainTypes: [],
      drill: [{ field: 'Customer' as unknown as 'CustomerID', value: 'C1', label: 'Bad' }],
    });
    expect(res.matchedRows).toBe(1);
  });

  it('rejects malformed numbers, caps drill chip count, and resets omitted params to defaults', () => {
    const tooMany = Array.from({ length: 30 }, (_, i) => ({
      field: 'Chain',
      value: `Chain ${i}`,
      label: `Chain ${i}`,
    }));
    const parsed = parseHashParams(
      `#year=2026abc&q=1.5&m=99&excludeM=0,abc,7&drill=${encodeURIComponent(JSON.stringify(tooMany))}`,
    );
    expect(parsed.cyYear).toBeUndefined();
    expect(parsed.quarters).toBeUndefined();
    expect(parsed.months).toBeUndefined();
    expect(parsed.excludedMonths).toEqual([7]);
    expect(parsed.drill).toHaveLength(20);

    const badJson = parseHashParams('#drill=%7Bnot-json');
    expect(badJson.drill).toBeUndefined();

    // Omitting ret, dlv, lfl, metric returns undefined so caller resets to defaults
    const defPeriod = defaultSelection(mockMeta.availability);
    const minimal = validateHashAgainstMeta(parseHashParams('#year=2026'), mockMeta, defPeriod);
    expect(minimal.metric).toBeUndefined();
    expect(minimal.driverLevel).toBeUndefined();
    expect(minimal.showReturns).toBeUndefined();
    expect(minimal.period.likeForLike).toBe(true);
    expect(minimal.period.cyYear).toBe(2026);
  });
});
