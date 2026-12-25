import { describe, expect, it } from 'vitest';
import { nightLight, seen } from '../src/sky/light';

describe('night light', () => {
  const dark = nightLight(-30, -20, 0.5), full = nightLight(-30, 60, 1), half = nightLight(-30, 60, 0.5);
  it('gives a suburban-edge dark sky with no Moon', () => { expect(dark.sqm).toBeGreaterThan(20.8); expect(dark.sqm).toBeLessThan(21.4); expect(dark.faintest).toBeGreaterThan(5.9); expect(dark.moonlight).toBe(0); });
  it('washes the sky out under a full Moon, much less under a half Moon', () => { expect(full.sqm).toBeGreaterThan(17.4); expect(full.sqm).toBeLessThan(18.8); expect(full.faintest).toBeLessThan(4.6); expect(half.moonlight).toBeLessThan(full.moonlight * 0.2); expect(half.faintest).toBeGreaterThan(full.faintest + 0.8); });
  it('gets steadily darker from sunset to full dark', () => { const b = [-1, -4, -7, -10, -13, -16, -19].map((a) => nightLight(a, -20, 0).total); for (let i = 1; i < b.length; i++) expect(b[i]).toBeLessThan(b[i - 1]); });
  it('loses faint stars when the yard lights are on', () => { expect(nightLight(-30, -20, 0, 1).faintest).toBeLessThan(dark.faintest - 0.7); });
  it('never makes a picture value that is broken or blinding', () => { for (let a = -40; a < 20; a += 0.5) for (const p of [0, 0.5, 1]) { const v = seen(nightLight(a, 40, p, 1).total); expect(Number.isFinite(v)).toBe(true); expect(v).toBeLessThan(0.31); } });
});
