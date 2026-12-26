import type { Points, Vector3 } from 'three';
import { DEG } from '../core/noise';
import { vec } from './ephem';

type Component = [east: number, north: number, mag: number, bv: number];
export type Multiple = [ra: number, dec: number, stars: Component[]];

// USNO Sixth Catalog of Orbits. P (yr), a (arcsec), i, node, T, e, argument of periastron.
export const ORBITS = {
  Castor: [459.1, 6.722, 115.107, 41.304, 1959.59, .3382, 251.84],
  Porrima: [169.104, 3.639, 149.46, 35.34, 2005.511, .8815, 255.02],
  Achird: [479.27, 12.04, 35.6, 278, 1889.93, .497, 269.8],
  Cyg61: [664.37, 24.36, 53.29, 174.88, 1700.37, .457, 149.32],
};

export function relative(id: keyof typeof ORBITS, year: number) {
  const [period, a, inc, node, epoch, e, peri] = ORBITS[id];
  const mean = 2 * Math.PI * (year - epoch) / period;
  let E = mean;
  for (let i = 0; i < 12; i++) E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = peri * DEG, n = node * DEG;
  const u = x * Math.cos(w) - y * Math.sin(w), v = (x * Math.sin(w) + y * Math.cos(w)) * Math.cos(inc * DEG);
  return [u * Math.sin(n) + v * Math.cos(n), u * Math.cos(n) - v * Math.sin(n)] as const;
}

// WDS angles measured from north through east. Close spectroscopic pairs are single points.
function at(rho: number, pa: number, mag: number, bv: number, origin?: Component): Component {
  return [(origin?.[0] ?? 0) + rho * Math.sin(pa * DEG), (origin?.[1] ?? 0) + rho * Math.cos(pa * DEG), mag, bv];
}
const thetaC = at(12.8, 132, 5.06, -.1);
export const SYSTEMS: Record<string, Multiple> = {
  Castor: [113.649417, 31.888278, [at(0,0,1.93,.03), at(0,0,2.97,.1)]],
  Porrima: [190.415, -1.449417, [at(0,0,3.48,.36), at(0,0,3.53,.37)]],
  Achird: [12.276208, 57.815194, [at(0,0,3.52,.58), at(0,0,7.36,1.39)]],
  Cyg61: [316.724792, 38.749417, [at(0,0,5.35,1.07), at(0,0,6.10,1.31)]],
  Rigel: [78.634458, -8.201639, [at(0,0,.3,-.03), at(9.4,204,6.8,-.1)]],
  Izar: [221.246417, 27.074972, [at(0,0,2.58,1.15), at(2.9,345,4.81,.02)]],
  CorCaroli: [194.006958, 38.318389, [at(0,0,2.85,-.03), at(19.2,229,5.52,.34)]],
  SigmaOri: [84.686542, -2.600056, [at(0,0,3.76,-.19), at(11.5,238,8.79,-.06), at(12.9,84,6.56,-.17), at(42,62,6.34,-.17)]],
  Trapezium: [83.815917, -5.387306, [at(0,0,6.55,0), at(8.8,32,7.49,.04), thetaC, at(21.4,97,6.38,0), at(4.5,350,11.1,.9), at(4.6,121,11.5,.1,thetaC)]],
  RLep: [74.90145, -14.806254, [at(0,0,8.08,2.7)]],
};

// Compare chords. Dot products of the packed float positions lose precision
// at this scale. 61 Cygni moved 46 arcsec between Tycho's mean epoch and J2000.
export function catalogueMask(list: Multiple[]) {
  const masks = list.map(system => ({
    d: vec(system[0],system[1]), radius2: (((system === SYSTEMS.Cyg61 ? 65 : 50) / 3600) * DEG) ** 2,
  }));
  return (d: Vector3) => masks.some(m => d.distanceToSquared(m.d) < m.radius2);
}

/** Update only the moving companions, once per simulated day. All centres share
 * the fixed catalogue frame used by the bright stars and Field Guide. */
export function movePairs(points: Points, list: Multiple[], ms: () => number) {
  let day = NaN;
  const pos = points.geometry.attributes.position;
  points.onBeforeRender = () => {
    const now = ms(), today = Math.floor(now / 86400000);
    if (today === day) return;
    day = today;
    const year = 2000 + (now - Date.UTC(2000, 0, 1, 12)) / 31557600000;
    for (const id of Object.keys(ORBITS) as (keyof typeof ORBITS)[]) {
      const system = SYSTEMS[id], [ra, dec] = system;
      const k = list.slice(0, list.indexOf(system)).reduce((i, s) => i + s[2].length, 1);
      const [east, north] = relative(id, year);
      const d = vec(ra, dec), n = vec(ra, dec + 90), e = n.clone().cross(d);
      d.addScaledVector(e, east * DEG / 3600).addScaledVector(n, north * DEG / 3600).normalize();
      pos.setXYZ(k, d.x, d.y, d.z);
    }
    pos.needsUpdate = true;
  };
}
