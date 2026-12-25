import { describe, expect, it } from 'vitest';
import { Ephemeris, POLE, vec } from '../src/sky/ephem';
import { LESSONS, NIGHTS, lightsStep, type Progress } from '../src/game/lessons';
import { Rig } from '../src/gear/rig';
import { HEADS, SCOPES, type HeadId, type ScopeId } from '../src/gear/specs';
import { House, HOUSE, LIGHTS } from '../src/world/house';

const DEG = Math.PI / 180;
const at = (ms: number) => { const e = new Ephemeris(); e.set(ms); return e; };
const progress = (o: Partial<Progress> = {}): Progress => ({ finderAligned: false, polarDone: false, logged: new Set(), focused: false, lightsOut: false, lit: [], adapted: 0, lookedAt: '', usedPowers: 0, usedMask: false, ...o });

describe('sky', () => {
  it('keeps Polaris within a degree of the pole, all night', () => {
    for (let h = 0; h < 10; h++) expect(at(Date.UTC(2020, 9, 23, h)).toWorld(vec(37.9546, 89.2641)).angleTo(POLE) / DEG).toBeLessThan(1);
  });
  it('puts Jupiter and Saturn a tenth of a degree apart at the great conjunction', () => {
    const e = at(Date.UTC(2020, 11, 21, 18, 20)); const sep = e.bodies.get('Jupiter')!.dir.angleTo(e.bodies.get('Saturn')!.dir) / DEG;
    expect(sep).toBeGreaterThan(0.08); expect(sep).toBeLessThan(0.13);
  });
  it('has every lesson target above the trees, in a dark sky', () => {
    for (const l of LESSONS) { const e = at(NIGHTS.find((n) => n.id === l.night)!.ms()); expect(e.sunAlt, l.id).toBeLessThan(-10); const b = e.bodies.get(l.target as never); if (b) expect(Math.asin(e.toWorld(b.dir).y) / DEG, l.id).toBeGreaterThan(15); }
  });
});

describe('mounts', () => {
  const rig = (scope: ScopeId, head: HeadId, weights: string[]) => { const r = new Rig({ [scope]: { group: null as never, extra: { axis: SCOPES[scope].r + 0.024 } } }); r.base = head === 'heavyEq' ? 'heavyTripod' : 'tripod'; r.head = head; r.scope = scope; r.weights = weights; r.eyepiece = 'e32'; r.finder = 'finder850'; r.diagonal = SCOPES[scope].diagonal; return r; };
  const canBalance = (r: Rig) => { const [a, b] = HEADS[r.head as HeadId].bar; for (r.weightPos = a; r.weightPos <= b; r.weightPos += 0.002) if (Math.abs(r.raTorque()) < r.raTolerance) return true; return false; };
  it('can balance every telescope that goes on an equatorial mount', () => {
    expect(canBalance(rig('refractor', 'eq', ['w5a']))).toBe(true); expect(canBalance(rig('newtonian', 'eq', ['w5a']))).toBe(true);
    expect(canBalance(rig('sct8', 'eq', ['w5a', 'w5b']))).toBe(true); expect(canBalance(rig('sct14', 'heavyEq', ['w10a', 'w10b', 'w10c']))).toBe(true);
  });
  it('needs counterweights', () => { expect(canBalance(rig('sct8', 'eq', []))).toBe(false); expect(canBalance(rig('sct14', 'heavyEq', ['w10a']))).toBe(false); });
  it('refuses parts in the wrong order, and says why', () => {
    const r = new Rig({}); expect(r.fit('sct8').ok).toBe(false); expect(r.fit('eq').why).toMatch(/tripod/);
    r.base = 'tripod'; r.head = 'eq'; expect(r.fit('sct14').why).toMatch(/heavy mount/); r.scope = 'sct8'; expect(r.fit('e32').why).toMatch(/diagonal/); r.diagonal = true; expect(r.fit('e32').ok).toBe(true);
    r.scope = 'mak'; expect(r.fit('e40').why).toMatch(/2-inch/); r.scope = 'newtonian'; r.diagonal = false; expect(r.fit('diagonal').ok).toBe(false); expect(r.fit('e32').ok).toBe(true);
  });
});

describe('house lights', () => {
  it('names the lights you missed until they are all off', () => {
    const s = lightsStep(progress({ lit: ['porch lights', 'kitchen lights'] })); expect(s.done).toBe(false); expect(s.how).toContain('porch lights and kitchen lights');
    expect(lightsStep(progress({ lightsOut: true })).done).toBe(true);
  });
  it('is part of every guided lesson', () => { for (const l of LESSONS.filter((x) => x.id !== 'free')) expect(l.steps(new Rig({}), progress()).some((s) => s.text === 'Turn off the lights'), l.id).toBe(true); });
  it('washes the sky out completely with everything on', () => expect(Object.values(LIGHTS).reduce((a, l) => a + l.stray, 0)).toBeGreaterThan(0.9));
  it('knows which room you are standing in', () => {
    const h = new House(); expect(h.roomAt(-5, -12)).toBe('living'); expect(h.roomAt(4, -12)).toBe('kitchen'); expect(h.roomAt(-5, -16)).toBe('bed'); expect(h.roomAt(-1, -16)).toBe('bath'); expect(h.roomAt(3, -16)).toBe('den'); expect(h.roomAt(0, 0)).toBeNull(); expect(h.roomAt(-1, HOUSE.z1 + 1)).toBeNull();
  });
});
