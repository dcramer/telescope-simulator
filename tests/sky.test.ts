import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { Ephemeris, vec, type BodyId } from '../src/sky/ephem';
import { cometAt, COMETS, days, redSpot, refraction, VARIABLES, variableMag } from '../src/sky/orbits';
import { Passes } from '../src/sky/passes';
import jpl from './horizons.json';

/** Positions from NASA/JPL Horizons for the yard, on five dates: [right ascension, declination, longitude facing us], in degrees. */
const TIMES = [Date.UTC(2020, 6, 23, 6), Date.UTC(2020, 9, 22, 2, 15), Date.UTC(2020, 10, 15, 9), Date.UTC(2020, 11, 22, 1, 30), Date.UTC(2023, 1, 25, 4, 48)];
const J = jpl as Record<string, number[][]>, SEC = 180 / Math.PI * 3600, at = (ms: number) => { const e = new Ephemeris(); e.set(ms); return e; }, sky = TIMES.map(at);
describe('against NASA/JPL Horizons', () => {
  it('puts the Moon and planets within 20 arcseconds, and Jupiter within 5', () => {
    for (const id of ['Moon', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] as BodyId[]) sky.forEach((e, i) => expect(e.bodies.get(id)!.dir.angleTo(vec(J[id][i][0], J[id][i][1])) * SEC, `${id} ${i}`).toBeLessThan(id === 'Jupiter' || id === 'Moon' ? 5 : 20));
  });
  it('puts their moons within 2 arcseconds of the right place beside them', () => {
    for (const [name, id] of [['Io', 'Jupiter'], ['Europa', 'Jupiter'], ['Callisto', 'Jupiter'], ['Titan', 'Saturn'], ['Rhea', 'Saturn'], ['Iapetus', 'Saturn']] as const) sky.forEach((e, i) => {
      const s = e.satellites.find((x) => x.name === name); if (!s) return; const got = s.dir.clone().sub(e.bodies.get(id)!.dir), want = vec(J[name][i][0], J[name][i][1]).sub(vec(J[id][i][0], J[id][i][1])); expect(got.sub(want).length() * SEC, `${name} ${i}`).toBeLessThan(2);
    });
  });
  it('turns the right side of the Moon, Mars and Jupiter towards us', () => {
    for (const [id, sign] of [['Moon', 1], ['Mars', -1], ['Jupiter', -1]] as const) sky.forEach((e, i) => { const b = e.bodies.get(id)!, to = b.dir.clone().negate(), lon = Math.atan2(to.dot(b.pole.clone().cross(b.prime)), to.dot(b.prime)) / Math.PI * 180, gap = lon - sign * J[id][i][2]; expect(Math.abs(gap - 360 * Math.round(gap / 360)), `${id} ${i}`).toBeLessThan(0.3); });
  });
  it('puts Comet NEOWISE within 15 arcseconds', () => {
    TIMES.slice(0, 4).forEach((ms, i) => { const g = A.GeoVector(A.Body.Sun, A.MakeTime(new Date(ms)), false), s = new THREE.Vector3(g.x, g.y, g.z), far = cometAt(COMETS[0], days(ms)).r.add(s).length(), p = cometAt(COMETS[0], days(ms) - far / 173.1446).r.add(s); expect(p.angleTo(vec(J.Neowise[i][0], J.Neowise[i][1])) * SEC).toBeLessThan(15); });
  });
});
describe('the rest of the sky', () => {
  it('lifts things near the horizon by half a degree, and not at all overhead', () => { expect(refraction(0, 0) / Math.PI * 180).toBeCloseTo(0.48, 1); expect(refraction(Math.PI / 2, 0)).toBeLessThan(1e-6); expect(refraction(Math.PI / 4, 0) * SEC).toBeCloseTo(60, -1); });
  it('eclipses the Moon on the right night only', () => { expect(at(Date.UTC(2022, 10, 8, 11)).eclipse.light).toBeLessThan(0.01); expect(at(Date.UTC(2022, 10, 8, 7)).eclipse.light).toBeGreaterThan(0.99); expect(at(Date.UTC(2022, 9, 9, 21)).eclipse.light).toBeGreaterThan(0.99); });
  it('dims Algol for ten hours in every sixty-nine', () => { const v = VARIABLES[0], t0 = (v.epoch - 2440587.5 + v.period * 2300) * 86400e3; expect(variableMag(v, t0)).toBeCloseTo(3.39, 1); expect(variableMag(v, t0 + 6 * 3600e3)).toBeCloseTo(2.12, 1); });
  it('keeps the Great Red Spot on a real longitude', () => { for (let y = 2015; y < 2030; y++) { const l = redSpot(days(Date.UTC(y, 5, 1))); expect(l).toBeGreaterThanOrEqual(0); expect(l).toBeLessThan(360); } });
  it('lights satellites only while the Sun reaches them', () => {
    const seen = (alt: number) => { const a = alt / 180 * Math.PI, sun = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0); let n = 0; for (let k = 0; k < 40; k++) { const p = new Passes(); p.launch('satellite', 1, 500); for (let t = 0; t < 900; t += 0.1) if (p.tick(t, sun, 0).some((s) => s.mag < 8)) n++; } return n; };
    expect(seen(-12)).toBeGreaterThan(50); expect(seen(-60)).toBe(0);
  });
});
