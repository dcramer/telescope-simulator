/**
 * Things people put up there: satellites, now and then a long line of new ones, and aeroplanes. A satellite only shines while the Sun
 * still reaches it, so most are seen in the hours after dusk and before dawn, and they fade out part way across as they enter the Earth's shadow.
 */
import * as THREE from 'three';
import { DEG } from '../core/noise';

const RE = 6378, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
interface Pass { kind: 'satellite' | 'plane'; r: number; a: THREE.Vector3; b: THREE.Vector3; w: number; t: number; until: number; std: number; flash: number; lag: number }
export interface Spot { dir: THREE.Vector3; mag: number; color: [number, number, number] }
export class Passes {
  private all: Pass[] = []; private next = 25; private jet = 120; private train = Math.random() < 0.3 ? 200 + Math.random() * 900 : 1e9; private last = 0;
  /** Starts one. `std` is its magnitude from 1000 km away. The path is a real circle round the Earth that passes near you. */
  launch(kind: Pass['kind'] = 'satellite', n = 1, high = 430 + Math.random() * 700, std = 3 + Math.random() * 2.6) {
    const km = kind === 'plane' ? 10.5 : high, r = RE + km, side = Math.random() < 0.5 ? -1 : 1, top = (kind === 'plane' ? 18 + Math.random() * 45 : 28 + Math.random() * 60) * DEG, tilt = Math.PI / 2 - top - Math.asin(RE / r * Math.cos(top)), going = (kind === 'plane' ? Math.random() * 360 : [40, 60, 90, 120, 140, 178, 2, 100][Math.floor(Math.random() * 8)] + Math.random() * 12) * DEG;
    const b = V(Math.sin(going), 0, -Math.cos(going)), a = Y.clone().applyAxisAngle(b, side * tilt), w = kind === 'plane' ? 0.24 / r : Math.sqrt(398600 / r ** 3), half = Math.acos(RE / r), flash = kind === 'satellite' && n === 1 && Math.random() < 0.18 ? 2 + Math.random() * 7 : 0;
    for (let i = 0; i < n; i++) this.all.push({ kind, r, a, b, w, t: -half / w - i * 1.3, until: half / w, std, flash, lag: Math.random() * 6 });
  }
  /** @param sun where the Sun is, y up */
  tick(time: number, sun: THREE.Vector3, sunAlt: number): Spot[] {
    const dt = Math.min(0.1, Math.max(0, time - this.last)); this.last = time; if (sunAlt < -3) { if ((this.next -= dt) < 0) { this.next = 20 - Math.log(1 - Math.random() * 0.98) * 70; this.launch(); } if ((this.jet -= dt) < 0) { this.jet = 150 + Math.random() * 500; this.launch('plane'); } if (sunAlt < -7 && (this.train -= dt) < 0) { this.train = 1e9; this.launch('satellite', 34, 380, 4.1); } }
    const out: Spot[] = []; this.all = this.all.filter((p) => p.t < p.until);
    for (const p of this.all) {
      p.t += dt; const at = p.a.clone().multiplyScalar(Math.cos(p.w * p.t)).addScaledVector(p.b, Math.sin(p.w * p.t)).multiplyScalar(p.r), to = at.clone().addScaledVector(Y, -RE), km = to.length(), dir = to.normalize(); if (dir.y < 0.01) continue;
      if (p.kind === 'plane') { const s = (time + p.lag) % 1.25, white = s < 0.05 || (s > 0.16 && s < 0.21), red = (time + p.lag * 2) % 1.05 < 0.12, far = 5 * Math.log10(km / 30); out.push({ dir, mag: (white ? -2.6 : 2.2) + far, color: white ? [1, 1, 1] : [1, 0.85, 0.6] }); if (red) out.push({ dir: dir.clone().addScaledVector(p.b, -0.03 / km).normalize(), mag: -0.4 + far, color: [1, 0.12, 0.05] }); continue; }
      const along = at.dot(sun), miss = at.clone().addScaledVector(sun, -along).length() - RE, lit = along > 0 ? 1 : THREE.MathUtils.smoothstep(miss, -12, 34); if (lit < 0.004) continue;
      const phase = Math.acos(THREE.MathUtils.clamp(-dir.dot(sun), -1, 1)), shine = (Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI; let mag = p.std + 5 * Math.log10(km / 1000) - 2.5 * Math.log10(Math.max(0.03, shine * 1.6) * lit); if (p.flash) mag += 1.8 - 4.2 * Math.max(0, Math.cos((time / p.flash) * 2 * Math.PI)) ** 14; out.push({ dir, mag, color: lit < 0.9 ? [1, 0.6 + 0.35 * lit, 0.35 + 0.5 * lit] : [1, 0.97, 0.9] });
    }
    return out;
  }
}
