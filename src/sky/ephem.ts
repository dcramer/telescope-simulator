import * as A from 'astronomy-engine';
import * as THREE from 'three';
import { DEG } from '../core/noise';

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
      const e = A.Equator(b, t, this.observer, false, true);
      const ax = A.RotationAxis(b, t), ill = A.Illumination(b, t);
      const pole = new THREE.Vector3(ax.north.x, ax.north.y, ax.north.z).normalize();
      // node of the body's equator on the J2000 equator, then spin round to the prime meridian
      const node = new THREE.Vector3(0, 0, 1).cross(pole).normalize();
      const prime = node.applyAxisAngle(pole, ax.spin * DEG);
      this.bodies.set(id, {
        id, dir: new THREE.Vector3(e.vec.x, e.vec.y, e.vec.z).normalize(), radius: Math.asin(RADIUS_KM[id] / (e.dist * AU_KM)),
        mag: ill.mag, pole, prime, sun: sunHelio(b), phase: ill.phase_fraction,
      });
    }
    const jup = A.Equator(A.Body.Jupiter, t, this.observer, false, true);
    const jm = A.JupiterMoons(t.AddDays(-jup.dist / 173.1446));
    this.satellites = ([['Io', jm.io, 5.0], ['Europa', jm.europa, 5.3], ['Ganymede', jm.ganymede, 4.6], ['Callisto', jm.callisto, 5.7]] as const)
      .map(([name, s, mag]) => ({ name, mag, dir: new THREE.Vector3(jup.vec.x + s.x, jup.vec.y + s.y, jup.vec.z + s.z).normalize() }))
      .filter((s) => !this.hidden(s.dir, 'Jupiter', new THREE.Vector3()));
    const sat = this.bodies.get('Saturn')!;
    const ph = (t.ut / 15.945) * 2 * Math.PI, u = new THREE.Vector3(0, 0, 1).cross(sat.pole).normalize(), v = sat.pole.clone().cross(u);
    this.satellites.push({ name: 'Titan', mag: 8.5, dir: sat.dir.clone().addScaledVector(u, Math.cos(ph) * 20.3 * sat.radius).addScaledVector(v, Math.sin(ph) * 20.3 * sat.radius).normalize() });
    const s = A.Equator(A.Body.Sun, t, this.observer, true, true), h = A.Horizon(t, this.observer, s.ra, s.dec, 'normal'); this.sunAlt = h.altitude; this.sun.set(Math.sin(h.azimuth * DEG) * Math.cos(h.altitude * DEG), Math.sin(h.altitude * DEG), -Math.cos(h.azimuth * DEG) * Math.cos(h.altitude * DEG));
  }
  private hidden(d: THREE.Vector3, id: BodyId, tmp: THREE.Vector3) { const b = this.bodies.get(id)!; return tmp.copy(d).sub(b.dir).length() < b.radius * 0.97; }

  /** World direction of a J2000 direction. */
  toWorld(d: THREE.Vector3, out = new THREE.Vector3()) { return out.copy(d).applyMatrix4(this.rot); }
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
