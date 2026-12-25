/**
 * Orbits and clocks of things in the sky, as plain sums with no graphics. Positions are J2000 equatorial unless a name says otherwise.
 * Saturn's moons were fitted to twenty years of NASA/JPL Horizons positions, and stay within about an arcsecond of them.
 */
import * as THREE from 'three';
import { DEG } from '../core/noise';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), J2000 = 2451545, OBL = 23.4392911 * DEG;
export const days = (ms: number) => ms / 86400e3 + 2440587.5 - J2000;

/** a in km, w and L in degrees at 2000 January 1.5, n in degrees a day, `mag` at an average opposition. */
interface Moon { name: string; a: number; e: number; w: number; L: number; n: number; pole: [number, number, number]; mag: number; radius: number }
export const SATURN_MOONS: Moon[] = [
  { name: 'Tethys', a: 294673, e: 0, w: 0, L: 190.14, n: 190.6979261, pole: [0.085538, 0.073134, 0.993647], mag: 10.2, radius: 531 },
  { name: 'Dione', a: 377416, e: 0.00026, w: 102.932, L: 176.954, n: 131.5349278, pole: [0.085492, 0.073213, 0.993645], mag: 10.4, radius: 561 },
  { name: 'Rhea', a: 527068, e: 0.00097, w: -149.093, L: 50.815, n: 79.6900464, pole: [0.083156, 0.074758, 0.993729], mag: 9.7, radius: 764 },
  { name: 'Titan', a: 1222351, e: 0.02862, w: -139.539, L: 11.136, n: 22.5769748, pole: [0.088158, 0.066457, 0.993887], mag: 8.4, radius: 2575 },
  { name: 'Iapetus', a: 3562329, e: 0.02838, w: -33.89, L: 172.416, n: 4.5379559, pole: [0.192853, -0.178698, 0.964819], mag: 11, radius: 735 },
];
/** Where a moon is from the middle of Saturn, in km. `d` is days since J2000 when the light left. */
export function saturnMoon(m: Moon, d: number, out = V()) {
  const pole = V(...m.pole), u = V(0, 0, 1).cross(pole).normalize(), v = pole.clone().cross(u), M = (m.L - m.w + m.n * d) * DEG, f = M + 2 * m.e * Math.sin(M) + 1.25 * m.e ** 2 * Math.sin(2 * M) + m.w * DEG, r = m.a * (1 - m.e * Math.cos(M));
  return out.set(0, 0, 0).addScaledVector(u, r * Math.cos(f)).addScaledVector(v, r * Math.sin(f));
}

/** The Great Red Spot drifts. System II longitudes measured by amateur observers, collected by Project Pluto: [year, degrees]. */
const SPOT: [number, number][] = [[2015, 226], [2015.92, 236], [2016.67, 253], [2017.58, 276], [2018.42, 288], [2019, 300], [2019.67, 315], [2020.25, 330], [2020.58, 339], [2020.92, 347], [2021.25, 357], [2021.67, 362], [2022.33, 374], [2022.83, 386], [2024, 410], [2024.75, 421], [2025.92, 439], [2030, 505]];
/** Its longitude in System III, degrees east, which is how Jupiter's map is laid out. */
export function redSpot(d: number) {
  const y = 2000 + d / 365.25; let i = 0; while (i < SPOT.length - 2 && SPOT[i + 1][0] < y) i++; const [a, b] = [SPOT[i], SPOT[i + 1]], two = a[1] + (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]);
  const west = two + 241.65 + 0.266 * d; return ((-west % 360) + 360) % 360;
}

/** Stars that change. Times are Julian dates of the faintest moment for the eclipsing ones and of the brightest for the rest. */
export interface Variable { name: string; ra: number; dec: number; epoch: number; period: number; mag: (phase: number, period: number) => number }
const wave = (hi: number, lo: number, rise: number) => (p: number) => { const x = p < 1 - rise ? p / (1 - rise) : (1 - p) / rise; return hi + (lo - hi) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, x))); };
export const VARIABLES: Variable[] = [
  // Algol: for ten hours in every 69 a dimmer star passes in front
  { name: 'Algol', ra: 47.0422, dec: 40.9556, epoch: 2452500.152, period: 2.867328, mag: (p, P) => { const h = Math.min(p, 1 - p) * P * 24, s = Math.abs(p - 0.5) * P * 24; return h < 4.9 ? 2.12 + 1.27 * (1 - h / 4.9) ** 1.15 : 2.12 + (s < 4.5 ? 0.06 * (1 - s / 4.5) : 0); } },
  { name: 'Sheliak', ra: 282.52, dec: 33.3627, epoch: 2436793.48, period: 12.93095, mag: (p) => 3.3 + 1.0 * Math.exp(-((Math.min(p, 1 - p) / 0.1) ** 2)) + 0.5 * Math.exp(-(((p - 0.5) / 0.11) ** 2)) + 0.08 * (1 + Math.cos(4 * Math.PI * p)) / 2 },
  { name: 'Delta Cephei', ra: 337.2929, dec: 58.4152, epoch: 2436075.445, period: 5.366341, mag: wave(3.48, 4.37, 0.25) },
  { name: 'Eta Aquilae', ra: 298.1182, dec: 1.0057, epoch: 2436084.656, period: 7.176641, mag: wave(3.48, 4.39, 0.32) },
  { name: 'Mira', ra: 34.8366, dec: -2.9776, epoch: 2444839, period: 331.96, mag: wave(3.1, 9.3, 0.38) },
];
export function variableMag(v: Variable, ms: number) {
  const t = days(ms) + J2000 - v.epoch; let n = t / v.period; if (v.name === 'Sheliak') n -= 3.86e-6 * n * n / v.period; return v.mag(n - Math.floor(n), v.period); // Beta Lyrae's period grows by 19 seconds a year
}

/** Orbit of a comet. Angles in degrees against the ecliptic, `T` is its closest approach to the Sun as a Julian date. `m0` and `k` give its brightness: m0 + 5 log(distance from us) + k log(distance from the Sun). */
export interface Comet { name: string; q: number; e: number; i: number; node: number; w: number; T: number; m0: number; k: number }
export const COMETS: Comet[] = [{ name: 'Comet NEOWISE', q: 0.29465125, e: 0.99917803, i: 128.93750276, node: 61.01042819, w: 37.27865845, T: 2459034.1788980, m0: 6.7, k: 11.3 }];
const GM = 0.00029591220828; // AU cubed a day squared
/** Place and speed around the Sun, in AU and AU a day. */
export function cometAt(c: Comet, d: number): { r: THREE.Vector3; v: THREE.Vector3 } {
  const a = c.q / (1 - c.e), n = Math.sqrt(GM / a ** 3), M = n * (d + J2000 - c.T); let lo = 0, hi = Math.PI; const m = Math.abs(M);
  for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2; if (x - c.e * Math.sin(x) < m) lo = x; else hi = x; } const E = (lo + hi) / 2 * Math.sign(M), b = Math.sqrt(1 - c.e ** 2), k = 1 - c.e * Math.cos(E), s = n * a / k;
  const cw = Math.cos(c.w * DEG), sw = Math.sin(c.w * DEG), cn = Math.cos(c.node * DEG), sn = Math.sin(c.node * DEG), ci = Math.cos(c.i * DEG), si = Math.sin(c.i * DEG);
  const P = V(cw * cn - sw * sn * ci, cw * sn + sw * cn * ci, sw * si), Q = V(-sw * cn - cw * sn * ci, -sw * sn + cw * cn * ci, cw * si), eq = (x: number, y: number) => V().addScaledVector(P, x).addScaledVector(Q, y).applyAxisAngle(V(1, 0, 0), OBL);
  return { r: eq(a * (Math.cos(E) - c.e), a * b * Math.sin(E)), v: eq(-s * Math.sin(E), s * b * Math.cos(E)) };
}
/** Carries a grain of dust forward for `t` days. Sunlight pushes it outwards, so it feels only (1 - push) of the Sun's pull. */
export function drift(r0: THREE.Vector3, v0: THREE.Vector3, push: number, t: number) {
  const r = r0.clone(), v = v0.clone(), g = GM * (1 - push), steps = Math.max(2, Math.ceil(t * 2)), h = t / steps, acc = (p: THREE.Vector3) => p.clone().multiplyScalar(-g / p.length() ** 3); let a = acc(r);
  for (let i = 0; i < steps; i++) { v.addScaledVector(a, h / 2); r.addScaledVector(v, h); a = acc(r); v.addScaledVector(a, h / 2); } return r;
}

/** How far the air lifts something above where it really is, in radians, for a height in radians (Saemundsson 1986). Thinner air at this height above the sea bends light less. */
export const refraction = (h: number, metres: number) => { const x = Math.max(h / DEG, -1.9); return Math.max(0, 1.02 / Math.tan((x + 10.3 / (x + 5.11)) * DEG)) / 60 * DEG * Math.exp(-metres / 8400); };
/** The same sum for the graphics card. `w` is a direction with y up. */
export const LIFT = (metres: number) => /* glsl */ `vec3 lift(vec3 w){ float x = max(degrees(asin(clamp(w.y,-1.0,1.0))),-1.9), R = max(0.0,1.02/tan(radians(x+10.3/(x+5.11))))*${(DEG / 60 * Math.exp(-metres / 8400)).toExponential(6)}; vec3 up = vec3(0.0,1.0,0.0)-w*w.y; return normalize(w+up*(R/max(length(up),1e-3))); }`;
