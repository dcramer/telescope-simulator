import { PARTS, focusStep, howTo } from '../src/gear/specs';
import { describe, expect, it } from 'vitest';
import { Ephemeris, POLE, SITE, nextPhase, vec } from '../src/sky/ephem';
import { LESSONS, MOONS, NIGHTS, SEASONS, lightsStep, realNight, type Progress } from '../src/game/lessons';
import { Rig } from '../src/gear/rig';
import { HEADS, SCOPES, twoHanded, type HeadId, type ScopeId } from '../src/gear/specs';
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

describe('choosing a night', () => {
  it('finds a real evening with the season and Moon you asked for', () => {
    for (const [s] of SEASONS) for (const [m] of MOONS) { const ms = realNight(s, m), e = at(ms), month = new Date(ms).getUTCMonth(), lit = e.bodies.get('Moon')!.phase; const name = `${s} ${m} ${new Date(ms).toISOString()}`;
      expect({ spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10], winter: [11, 0, 1] }[s], name).toContain(month); if (m === 'none') expect(lit, name).toBeLessThan(0.04); if (m === 'half') { expect(lit, name).toBeGreaterThan(0.3); expect(lit, name).toBeLessThan(0.68); } if (m === 'full') expect(lit, name).toBeGreaterThan(0.86); }
  });
});

describe('mounts', () => {
  const rig = (scope: ScopeId, head: HeadId, weights: string[]) => { const r = new Rig({ [scope]: { group: null as never, extra: { axis: SCOPES[scope].r + 0.024 } } }); r.base = head === 'heavyEq' ? 'heavyTripod' : 'tripod'; r.head = head; r.scope = scope; r.weights = weights; r.eyepiece = 'e32'; r.finder = 'finder850'; r.diagonal = SCOPES[scope].diagonal; return r; };
  const canBalance = (r: Rig) => { const [a, b] = HEADS[r.head as HeadId].bar; for (let p = a; p <= b; p += 0.002) { r.packWeights(p); if (Math.abs(r.raTorque()) < r.raTolerance) return true; } return false; };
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

describe('focus and weights', () => {
  it('has several fine steps inside the sharp zone of every telescope', () => { for (const s of Object.values(SCOPES)) { const n = s.focal / s.aperture, sharp = 2 * 0.0011 * n * n; expect(sharp / focusStep(n, 1), s.id).toBeGreaterThanOrEqual(6); expect(22 / focusStep(n, 25), s.id).toBeLessThan(170); } });
  it('slides one weight at a time, and the next one blocks it', () => {
    const r = new Rig({}); r.head = 'eq'; r.weights = ['w5a', 'w5b']; r.weightAt = { w5a: 0.12, w5b: 0.25 }; expect(r.slideWeight('w5a', 0.05)).toBe(false); expect(r.weightAt.w5b).toBe(0.25); expect(r.slideWeight('w5a', 1)).toBe(true); expect(r.weightAt.w5a).toBeCloseTo(0.25 - HEADS.eq.weightStep); expect(r.weightAt.w5b).toBe(0.25);
    expect(r.slideWeight('w5b', -1)).toBe(true); expect(r.weightAt.w5a).toBeCloseTo(0.25 - HEADS.eq.weightStep); r.slideWeight('w5b', 9); expect(r.weightAt.w5b).toBe(HEADS.eq.bar[1]);
  });
  it('plugs the controller into equatorial mounts only', () => { const r = new Rig({}); expect(r.fit('controller').ok).toBe(false); r.base = 'tripod'; r.head = 'altaz'; expect(r.fit('controller').ok).toBe(false); r.head = 'eq'; expect(r.fit('controller').ok).toBe(true); r.controller = true; expect(r.blocker('eq').why).toMatch(/controller/); });
});

describe('hands', () => {
  it('needs both hands for heavy or awkward things only', () => {
    for (const i of ['tripod', 'heavyTripod', 'dobBase', 'eq', 'heavyEq', 'sct8', 'sct14', 'dob', 'newtonian', 'w10a']) expect(twoHanded(i), i).toBe(true); for (const i of ['e32', 'finder850', 'diagonal', 'mask', 'w5a', 'altaz', 'refractor', 'mak', 'flashlight', 'compass']) expect(twoHanded(i), i).toBe(false);
  });
});

describe('sky motion', () => {
  it('turns once in a sidereal day, about the pole', () => {
    const t0 = Date.UTC(2020, 9, 23, 2), v = vec(100, 20), turn = (ms: number) => v.clone().applyMatrix4(at(ms).rot), a = turn(t0), hour = turn(t0 + 3600e3), day = turn(t0 + 86164.09e3); expect(a.angleTo(day) / DEG).toBeLessThan(0.02);
    const flat = (x: typeof a) => x.clone().addScaledVector(POLE, -x.dot(POLE)); expect(flat(a).angleTo(flat(hour)) / DEG).toBeCloseTo(15.041, 1);
  });
  it('matches published positions for the yard', () => { // Sirius, 1 January 2021, 06:00 UT, worked out by hand from its sidereal time
    const e = at(Date.UTC(2021, 0, 1, 6)), w = e.toWorld(vec(101.287, -16.716)), alt = Math.asin(w.y) / DEG; const gmst = (280.46061837 + 360.98564736629 * (Date.UTC(2021, 0, 1, 6) / 86400e3 + 2440587.5 - 2451545)) % 360, H = (gmst + SITE.lon - 101.55) * DEG, want = Math.asin(Math.sin(SITE.lat * DEG) * Math.sin(-16.75 * DEG) + Math.cos(SITE.lat * DEG) * Math.cos(-16.75 * DEG) * Math.cos(H)) / DEG; expect(alt).toBeCloseTo(want, 0);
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
describe('gear notes', () => {
  it('explains every piece of gear', () => { for (const p of PARTS) expect(howTo(p).length, p.id).toBeGreaterThan(0); });
  it('counts down to the next part of the night', () => { const a = nextPhase(Date.UTC(2020, 9, 23, 2, 15))!; expect(a.ms).toBeGreaterThan(Date.UTC(2020, 9, 23, 2, 15)); const names = [a.name]; let t = a.ms + 1000; for (let i = 0; i < 3; i++) { const n = nextPhase(t)!; names.push(n.name); t = n.ms + 1000; } expect(new Set(names).size).toBe(4); });
});
