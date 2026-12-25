import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { impactShape, nightMix, pick, seamless, Sound, zoneMix, type Zone } from '../src/game/audio';

const DIR = 'public/audio/', ZONES: Zone[] = ['outside', 'shed', 'living', 'kitchen', 'bed', 'bath', 'den'];

describe('variation', () => {
  it('never picks the same one twice running, and reaches them all', () => {
    for (const n of [2, 3, 8]) { const seen = new Set<number>(); let last = -1; for (let i = 0; i < 600; i++) { const k = pick(n, last); expect(k).not.toBe(last); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(n); seen.add(k); last = k; } expect(seen.size).toBe(n); }
  });
  it('copes with the ends of the range', () => { expect(pick(1, 0)).toBe(0); expect(pick(4, -1, 0.9999)).toBe(3); expect(pick(4, 3, 0.9999)).toBe(2); expect(pick(4, 0, 0)).toBe(1); });
});

describe('places', () => {
  it('keeps the night outdoors, and lets some in through an open door', () => {
    const out = zoneMix('outside', false);
    for (const z of ZONES.slice(1)) { const m = zoneMix(z, false); expect(m.night, z).toBeLessThan(out.night); expect(m.cut, z).toBeLessThan(out.cut); }
    for (const z of ['living', 'kitchen', 'bed', 'bath', 'den'] as Zone[]) { expect(zoneMix(z, true).night, z).toBeGreaterThan(zoneMix(z, false).night); expect(zoneMix(z, true).night, z).toBeLessThanOrEqual(zoneMix('living', true).night); }
  });
  it('gives the bathroom the most echo and the yard the least', () => { const wet = ZONES.map((z) => zoneMix(z, false).wet); expect(Math.max(...wet)).toBe(zoneMix('bath', false).wet); expect(Math.min(...wet)).toBe(zoneMix('outside', false).wet); });
  it('has the fridge loudest in the kitchen and the tubes only in the shed and yard', () => { for (const z of ZONES) { expect(zoneMix(z, false).fridge).toBeLessThanOrEqual(zoneMix('kitchen', false).fridge); if (z !== 'shed' && z !== 'outside') expect(zoneMix(z, false).tube).toBe(0); } });
  it('has crickets on warm nights only, and more wind with more breeze', () => { expect(nightMix(false, 0.5).crickets).toBe(0); expect(nightMix(true, 0.5).crickets).toBeGreaterThan(0); expect(nightMix(false, 1).gusts).toBeGreaterThan(nightMix(false, 0.2).gusts); expect(nightMix(true, 9)).toEqual(nightMix(true, 1)); });
});

describe('impacts', () => {
  it('is louder when faster and deeper when heavier', () => { expect(impactShape(2, 4).gain).toBeGreaterThan(impactShape(2, 1).gain); expect(impactShape(12, 2).rate).toBeLessThan(impactShape(0.2, 2).rate); expect(impactShape(2, 0.05).gain).toBe(0); expect(impactShape(50, 50).gain).toBeLessThan(1); });
});

describe('files', () => {
  it('joins a loop without a step, whatever delay the decoder adds', () => {
    const len = 4800, wave = (i: number) => Math.sin(i / len * Math.PI * 2 * 37), step = 2 * Math.PI * 37 / len;
    for (const delay of [0, 529, 1105, 2257]) { const d = Float32Array.from({ length: len + 6000 }, (_, i) => wave(i - 2500 - delay)), y = seamless(d, 2500, len, 480); expect(y.length).toBe(len); expect(Math.abs(y[0] - y[len - 1])).toBeLessThan(step * 1.01); }
  });
  const m = JSON.parse(readFileSync(DIR + 'manifest.json', 'utf8'));
  it('has every clip the game asks for', () => {
    const src = readFileSync('src/game/audio.ts', 'utf8'), have = new Set([...Object.keys(m.fx.clips), ...Object.keys(m.far.clips), ...Object.keys(m.owl.clips)]);
    const asked = [...src.matchAll(/\bp\('([a-z-]+)'/g), ...src.matchAll(/play\('([a-z-]+)'/g), ...src.matchAll(/\['([a-z-]+)', 0?\.?\d/g), ...src.matchAll(/'((?:thud|metal|switch|door)-[a-z]+)'/g)].map((x) => x[1]).filter((k) => !k.endsWith('-'));
    expect(asked.length).toBeGreaterThan(40); for (const k of [...asked, ...['grass', 'stone', 'wood', 'concrete', 'tile', 'rug', 'deck'].map((s) => 'step-' + s)]) expect(have.has(k), k).toBe(true);
    for (const s of ['grass', 'stone', 'wood', 'concrete', 'tile', 'rug', 'deck']) expect(m.fx.clips['step-' + s].length).toBeGreaterThan(4); for (const k of ['fx', 'far', 'owl', ...Object.keys(m.loops)]) expect(existsSync(DIR + k + '.mp3'), k).toBe(true);
  });
  it('stays under 3 MB', () => { expect(readdirSync(DIR).reduce((s, f) => s + statSync(DIR + f).size, 0)).toBeLessThan(3e6); });
});

it('does nothing, quietly, before it has been started', () => { const s = new Sound(); s.step(true); s.step('tile', 3, 12); s.impact('metal', 4, 3, 'stone'); s.flop(); s.slam(2); s.owl(); s.door(true); s.tubeLight(true); s.slew(1); s.setVolume(0.4); s.update(0.016, { pos: { x: 0, y: 1.6, z: 0 }, yaw: 0, zone: 'shed', doorOpen: false, breeze: 0.3 }); expect(s.volume).toBe(0.4); });
