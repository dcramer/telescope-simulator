import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { DEG } from '../core/noise';
import { days, refraction, SATURN_MOONS, saturnMoon } from './orbits';

/** Where the yard is. The sky, the mount's angle, the compass and the clock are all worked out from this. `magnetic` is how far east of true north a compass points. */
export interface Place { id: string; name: string; lat: number; lon: number; height: number; tz: string; magnetic: number }
export const PLACES: Place[] = [{ id: 'boulder', name: 'Boulder, Colorado', lat: 40, lon: -105.2, height: 1600, tz: 'America/Denver', magnetic: 8 }];
export const SITE: Place = { ...PLACES[0] };
export const SIDEREAL = (2 * Math.PI) / 86164.0905; // rad per second
const AU_KM = 149597870.7;

export type BodyId = 'Moon' | 'Mercury' | 'Venus' | 'Mars' | 'Jupiter' | 'Saturn' | 'Uranus' | 'Neptune';
export const BODIES: BodyId[] = ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const RADIUS_KM: Record<BodyId, number> = { Moon: 1737.4, Mercury: 2439.7, Venus: 6051.8, Mars: 3396.2, Jupiter: 71492, Saturn: 60268, Uranus: 25559, Neptune: 24764 };

export interface BodyState {
  id: BodyId; dir: THREE.Vector3; radius: number; mag: number;
  pole: THREE.Vector3; prime: THREE.Vector3; sun: THREE.Vector3; phase: number;
}
export interface Satellite { name: string; dir: THREE.Vector3; mag: number }
const JUPITER_MOONS = [['Io', 'io', 5.0, 1821.6], ['Europa', 'europa', 5.3, 1560.8], ['Ganymede', 'ganymede', 4.6, 2631.2], ['Callisto', 'callisto', 5.7, 2410.3]] as const;

export const vec = (ra: number, dec: number) => {
  const a = ra * DEG, d = dec * DEG;
  return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
};

/** Real positions for the backyard: J2000 equatorial to world (x east, y up, z south). */
export class Ephemeris {
  observer = new A.Observer(SITE.lat, SITE.lon, SITE.height);
  ms = Date.UTC(2020, 9, 23, 2, 15);
  /** J2000 equatorial -> world rotation. */
  rot = new THREE.Matrix4();
  bodies = new Map<BodyId, BodyState>();
  satellites: Satellite[] = [];
  /** Jupiter's four big moons from its middle, in Jupiter's own radii, with their size as `w`. They throw shadows on it. */
  shadows = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1e3, 0));
  /** The Earth's shadow where the Moon is: a point on its middle line, seen from the Moon's middle, then its direction, in the Moon's radii. `umbra` and `penumbra` are how wide it is there. */
  eclipse = { at: new THREE.Vector3(0, 0, 1e3), along: new THREE.Vector3(1, 0, 0), umbra: 0, penumbra: 0, /** how much sunlight still reaches the Moon, 0 to 1 */ light: 1 };
  sunJ = new THREE.Vector3(1, 0, 0); /** The Earth from the Sun, in AU. */ earth = new THREE.Vector3(1, 0, 0);
  sunAlt = -40; /** where the Sun is, in the yard's axes */ sun = new THREE.Vector3(1, -1, 0);
  private lastBodies = 0;

  set(ms: number) { this.ms = ms; this.lastBodies = 0; this.update(); }

  update() {
    const t = A.MakeTime(new Date(this.ms));
    const m = A.Rotation_EQJ_HOR(t, this.observer).rot;
    // astronomy-engine's horizontal frame is x north, y west, z up
    this.rot.set(
      -m[0][1], -m[1][1], -m[2][1], 0,
      m[0][2], m[1][2], m[2][2], 0,
      -m[0][0], -m[1][0], -m[2][0], 0,
      0, 0, 0, 1);
    // keep the sub-millisecond remainder so tracking at 300x stays smooth
    const frac = (this.ms - Math.floor(this.ms)) / 1000;
    if (frac) this.rot.premultiply(new THREE.Matrix4().makeRotationAxis(POLE, -SIDEREAL * frac));
    if (Math.abs(this.ms - this.lastBodies) > 1000) { this.lastBodies = this.ms; this.updateBodies(t); }
  }

  private updateBodies(t: A.AstroTime) {
    const sunHelio = (b: A.Body) => { const g = A.GeoVector(b, t, true); const s = A.GeoVector(A.Body.Sun, t, true); return new THREE.Vector3(s.x - g.x, s.y - g.y, s.z - g.z).normalize(); };
    for (const id of BODIES) {
      const b = A.Body[id as keyof typeof A.Body];
      // the star charts leave out the tilt that our own speed gives to light, so it is left out here too, or planets would sit 20 arcseconds off among the stars
      const e = A.Equator(b, t, this.observer, false, false);
      if (id === 'Moon') { const p = A.HelioVector(A.Body.Earth, t.AddDays(-0.01)), q = A.HelioVector(A.Body.Earth, t.AddDays(0.01)), k = e.dist / 0.02 / 173.1446; e.vec.x -= (q.x - p.x) * k; e.vec.y -= (q.y - p.y) * k; e.vec.z -= (q.z - p.z) * k; } // the same tilt again: the Moon travels with us, so it needs the opposite correction
      const ax = A.RotationAxis(b, t.AddDays(-e.dist / 173.1446)), ill = A.Illumination(b, t);
      const pole = new THREE.Vector3(ax.north.x, ax.north.y, ax.north.z).normalize();
      // node of the body's equator on the J2000 equator, then spin round to the prime meridian
      const node = new THREE.Vector3(0, 0, 1).cross(pole).normalize();
      const prime = node.applyAxisAngle(pole, ax.spin * DEG);
      this.bodies.set(id, {
        id, dir: new THREE.Vector3(e.vec.x, e.vec.y, e.vec.z).normalize(), radius: Math.asin(RADIUS_KM[id] / (e.dist * AU_KM)),
        mag: ill.mag, pole, prime, sun: sunHelio(b), phase: ill.phase_fraction,
      });
    }
    // moons: gone when behind the planet or in its shadow, and in front of its face now and then
    const moon = (name: string, mag: number, id: BodyId, dist: number, r: THREE.Vector3, sunDist: number) => {
      const b = this.bodies.get(id)!, R = RADIUS_KM[id] / AU_KM, p = b.dir.clone().multiplyScalar(dist).add(r), depth = r.dot(b.dir), side = r.clone().addScaledVector(b.dir, -depth).length(), away = -r.dot(b.sun), off = r.clone().addScaledVector(b.sun, away).length();
      if ((depth > 0 && side < R * 0.95) || (away > 0 && off < R * 0.97)) return; this.satellites.push({ name, mag: mag + 5 * Math.log10(dist * sunDist) + (side < R ? 3.4 : 0), dir: p.normalize() });
    };
    this.satellites = []; const far = (b: A.Body) => { const h = A.HelioVector(b, t); return Math.hypot(h.x, h.y, h.z); };
    const jup = A.Equator(A.Body.Jupiter, t, this.observer, false, false), jm = A.JupiterMoons(t.AddDays(-jup.dist / 173.1446)), jd = far(A.Body.Jupiter);
    JUPITER_MOONS.forEach(([name, key, mag, km], i) => { const s = jm[key], r = new THREE.Vector3(s.x, s.y, s.z), k = AU_KM / RADIUS_KM.Jupiter; moon(name, mag - 5 * Math.log10(5.203 * 4.203), 'Jupiter', jup.dist, r, jd); this.shadows[i].set(r.x * k, r.y * k, r.z * k, km / RADIUS_KM.Jupiter); });
    const sat = A.Equator(A.Body.Saturn, t, this.observer, false, false), sd = far(A.Body.Saturn), then = days(this.ms) - sat.dist / 173.1446;
    for (const m of SATURN_MOONS) { const r = saturnMoon(m, then).divideScalar(AU_KM); let mag = m.mag - 5 * Math.log10(9.55 * 8.55); if (m.name === 'Iapetus') { const w = new THREE.Vector3(0, 0, 1).cross(this.bodies.get('Saturn')!.dir).normalize(); mag -= 0.85 * -r.dot(w) / r.length(); } moon(m.name, mag, 'Saturn', sat.dist, r, sd); } // Iapetus has one bright side and one dark side
    const g = A.GeoVector(A.Body.Sun, t, false), gm = A.GeoVector(A.Body.Moon, t, false), sunG = new THREE.Vector3(g.x, g.y, g.z), moonG = new THREE.Vector3(gm.x, gm.y, gm.z).multiplyScalar(AU_KM); this.earth.copy(sunG).negate(); this.sunJ.copy(sunG).normalize();
    { const E = this.eclipse, a = E.along.copy(this.sunJ).negate(), D = moonG.dot(a), km = RADIUS_KM.Moon, off = moonG.clone().addScaledVector(a, -D).length() / km; E.at.copy(moonG).multiplyScalar(-1 / km); E.umbra = D > 0 ? (6378 * 1.02 - D * 0.00461) / km : 0; E.penumbra = D > 0 ? (6378 * 1.02 + D * 0.0047) / km : 0; E.light = D > 0 ? 0.0004 + 0.9996 * THREE.MathUtils.smoothstep(off, E.umbra - 1, E.penumbra + 0.6) : 1; }
    const s = A.Equator(A.Body.Sun, t, this.observer, true, true), h = A.Horizon(t, this.observer, s.ra, s.dec, 'normal'); this.sunAlt = h.altitude; this.sun.set(Math.sin(h.azimuth * DEG) * Math.cos(h.altitude * DEG), Math.sin(h.altitude * DEG), -Math.cos(h.azimuth * DEG) * Math.cos(h.altitude * DEG));
  }

  /** Where a J2000 direction appears from the yard. The air lifts it a little, by half a degree at the horizon. */
  toWorld(d: THREE.Vector3, out = new THREE.Vector3()) { out.copy(d).applyMatrix4(this.rot); const up = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y), l = up.length(); return l < 1e-3 ? out : out.addScaledVector(up, Math.tan(refraction(Math.asin(THREE.MathUtils.clamp(out.y, -1, 1)), SITE.height)) / l).normalize(); }
  static altAz(w: THREE.Vector3) { return { alt: Math.asin(THREE.MathUtils.clamp(w.y, -1, 1)) / DEG, az: (Math.atan2(w.x, -w.z) / DEG + 360) % 360 }; }
}

/** The true celestial pole as seen from the yard. */
export const POLE = new THREE.Vector3();
/** Moves the yard. Call before anything is built or an Ephemeris is made. North of the equator only, for now: the polar scope is made for Polaris. */
export function setPlace(p: Place) { Object.assign(SITE, p); POLE.set(0, Math.sin(p.lat * DEG), -Math.cos(p.lat * DEG)); }
setPlace(PLACES[0]);

export const localTime = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: SITE.tz, hour: '2-digit', minute: '2-digit' }).format(ms);
export const localDate = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: SITE.tz, day: 'numeric', month: 'long', year: 'numeric' }).format(ms);

const PHASES: [string, number, number][] = [['TO BRIGHT STARS', -1, -6], ['TO FULL DARK', -1, -18], ['TO FIRST LIGHT', 1, -18], ['TO DAWN', 1, -6]];
let ahead: { from: number; ms: number; name: string } | null = null;
/** The next change in how dark the sky is, from the height of the Sun. */
export function nextPhase(ms: number) {
  if (ahead && ms >= ahead.from && ms < ahead.ms) return ahead; const o = new A.Observer(SITE.lat, SITE.lon, SITE.height); ahead = null;
  for (const [name, dir, alt] of PHASES) { const t = A.SearchAltitude(A.Body.Sun, o, dir, new Date(ms), 1, alt); if (t && (!ahead || t.date.getTime() < ahead.ms)) ahead = { from: ms, ms: t.date.getTime(), name }; } return ahead;
}
