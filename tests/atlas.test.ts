import { describe, expect, it } from 'vitest';
import { vec } from '../src/sky/ephem';
import atlas from '../src/data/atlas.json';
import { TARGETS, MULTIPLES } from '../src/sky/catalog';
import { SYSTEMS, relative, catalogueMask } from '../src/sky/pairs';

describe('Field Guide', () => {
  it('has one entry per target, including every survey centre', () => {
    const index = new Map(TARGETS.map(t => [t.id, t]));
    expect(index.size).toBe(TARGETS.length);
    for (const [id, { ra, dec, size, mag, kind }] of Object.entries(atlas)) {
      expect(index.get(id)).toMatchObject({ ra, dec, size, mag, kind, see: expect.stringMatching(/\S/), power: expect.stringMatching(/x/) });
    }
    for (const [id, system] of Object.entries(SYSTEMS)) {
      expect(index.has(id)).toBe(true);
      expect(MULTIPLES.filter(p => p === system)).toHaveLength(1);
    }
  });
});

describe('visual pairs', () => {
  // WDS last measured PA (north through east) and separation, independent of ORB6.
  it.each([
    ['Castor', 2026, 49, 5.7], ['Porrima', 2024, 352, 3.2],
    ['Cyg61', 2025, 154, 32], ['Achird', 2025, 327, 13.5],
  ] as const)('%s agrees with the WDS observation in %i', (id, year, angle, separation) => {
    const [e,n] = relative(id, year);
    expect(Math.abs(Math.hypot(e,n) - separation)).toBeLessThan(.2);
    expect(Math.abs((360 + Math.atan2(e,n) * 180 / Math.PI) % 360 - angle)).toBeLessThan(2);
  });
  it('closes Porrima around periastron and reopens it', () => {
    expect(Math.hypot(...relative('Porrima', 2005.511))).toBeLessThan(.45);
    expect(Math.hypot(...relative('Porrima', 2026))).toBeGreaterThan(3.5);
  });
  it('masks older Tycho components of fast-moving 61 Cygni', () => {
    const hidden = catalogueMask(MULTIPLES);
    const [ra, dec] = SYSTEMS.Cyg61;
    expect(hidden(vec(ra - 19 / 2800, dec - 53 / 3600))).toBe(true);
    expect(hidden(vec(ra, dec + 75 / 3600))).toBe(false);
  });
  it('measures F from C in the Trapezium', () => {
    const [, , c, , , f] = SYSTEMS.Trapezium[2];
    expect(Math.hypot(f[0]-c[0], f[1]-c[1])).toBeCloseTo(4.6);
    expect(f[2]).toBe(11.5);
  });
});
