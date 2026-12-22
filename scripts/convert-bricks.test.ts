import { describe, expect, it } from 'vitest';
import { parseBricksRows } from './convert-bricks';

describe('convert-bricks parseBricksRows', () => {
  it('normalizes keys, drops invalid coords, deduplicates, and flags co-located pins without moving them', () => {
    const res = parseBricksRows(
      [
        { Brick: 'Sidi Beshr', Territory: 'Alex', Region: 'Alex', Governorate: 'Alexandria', Latitude: 31.26124, Longitude: 29.98994 },
        { Brick: 'Sidi Beshr Bahary', Territory: 'Alex', Region: 'Alex', Governorate: 'Alexandria', Latitude: 31.26124, Longitude: 29.98994 },
        { Brick: '  sidi beshr  ', Territory: 'Dup', Region: 'Alex', Governorate: 'Alexandria', Latitude: 31.26124, Longitude: 29.98994 },
        { Brick: 'Missing Lat', Territory: 'Cairo', Region: 'Cairo', Governorate: 'Cairo', Latitude: null, Longitude: 31.2 },
        { Brick: 'Maadi', Territory: 'Cairo South', Region: 'Cairo', Governorate: 'Cairo', Latitude: 29.96, Longitude: 31.25 },
      ],
      'test_bricks.xlsx',
    );

    expect(res.droppedInvalidCoords).toBe(1);
    expect(res.duplicatesRemoved).toBe(1);
    expect(res.catalog.bricks).toHaveLength(3);
    expect(res.coLocatedGroups).toBe(1);
    expect(res.coLocatedBricks).toBe(2);

    const sb = res.catalog.bricks.find((b) => b.key === 'sidi beshr')!;
    const sbb = res.catalog.bricks.find((b) => b.key === 'sidi beshr bahary')!;
    const maadi = res.catalog.bricks.find((b) => b.key === 'maadi')!;

    // Exact true coordinates preserved (no permanent 50m offset)
    expect(sb.lat).toBe(31.26124);
    expect(sb.lon).toBe(29.98994);
    expect(sbb.lat).toBe(31.26124);
    expect(sbb.lon).toBe(29.98994);
    expect(sb.coLocated).toBe(true);
    expect(sb.coordGroupSize).toBe(2);
    expect(maadi.coLocated).toBeUndefined();

    expect(res.catalog.regionGovs).toEqual({
      Alex: ['Alexandria'],
      Cairo: ['Cairo'],
    });
  });

  it('throws when required columns are missing', () => {
    expect(() => parseBricksRows([{ Brick: 'Maadi', Lat: 29.9 }], 'bad.xlsx')).toThrow(
      /Missing required column/i,
    );
  });
});
