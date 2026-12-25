import * as THREE from 'three';
import { DEG, hash2, rng } from '../core/noise';
import { vec } from './ephem';

/** Stars brighter than this are always loaded. Fainter ones come in tiles, as you point at them. Made by tools/build-sky.py. */
export const SPLIT = 8, CAP = 90000;
/** The tiles stop here. */
const DEEP = 11.6;
// the colour of a glowing body as hot as each star, softened as the eye sees it
const BV: [number, number[]][] = [[-0.4, [0.58, 0.7, 1]], [0, [0.75, 0.84, 1]], [0.4, [0.96, 0.96, 1]], [0.65, [1, 0.95, 0.86]], [1, [1, 0.84, 0.64]], [1.5, [1, 0.7, 0.42]], [2.2, [1, 0.52, 0.26]], [3, [1, 0.4, 0.18]]];
export function bvColor(ci: number, out: Float32Array | number[], o: number) {
  let i = 1; while (i < BV.length - 1 && BV[i][0] < ci) i++;
  const [a, ca] = BV[i - 1], [b, cb] = BV[i], t = THREE.MathUtils.clamp((ci - a) / (b - a), 0, 1);
  for (let k = 0; k < 3; k++) out[o + k] = ca[k] + (cb[k] - ca[k]) * t;
}
interface Stars { pos: Float32Array; mag: Float32Array; col: Float32Array }
function put(s: Stars, i: number, ra: number, dec: number, m: number, ci: number) { const a = ra * DEG, d = dec * DEG, c = Math.cos(d); s.pos[i * 3] = c * Math.cos(a); s.pos[i * 3 + 1] = c * Math.sin(a); s.pos[i * 3 + 2] = Math.sin(d); s.mag[i * 2] = m; bvColor(ci, s.col, i * 3); }
const make = (n: number): Stars => ({ pos: new Float32Array(n * 3), mag: new Float32Array(n * 2), col: new Float32Array(n * 3) });
/** Eight bytes a star: 22 bits each for right ascension and declination, 10 each for brightness and colour. */
export function unpack(u: Uint32Array) { const n = u.length / 2, s = make(n); for (let i = 0; i < n; i++) { const a = u[i * 2], b = u[i * 2 + 1]; put(s, i, (a >>> 10) / 4194304 * 360, (b >>> 10) / 4194304 * 180 - 90, (a & 1023) / 50 - 2, (b & 1023) / 300 - 0.5); } return s; }

interface Tile { s: Stars | null; dens: number; used: number }
interface Field { id: string; dir: THREE.Vector3; r: number; cos: number; s?: Stars; pending?: boolean; to: number }
const across = (band: number) => Math.max(1, Math.round(36 * Math.cos((band * 10 - 85) * DEG)));

/** Real stars for the piece of sky you point at. Tiles come from the game's own files, and only the last few dozen are kept. */
export class StarTiles {
  private base = ''; private got = new Map<string, Tile>(); private fields: Field[] = []; private news = false; private n = 0; private shown = '';
  constructor(private hidden: (d: THREE.Vector3) => boolean) {}
  async load(base: string) {
    this.base = base;
    const { fields }: { fields: [string, number, number, number, number][] } = await fetch(base + 'fields.json').then(r => r.json());
    this.fields = fields.map(([id, ra, dec, r, to]) => ({ id, dir: vec(ra, dec), r, cos: Math.cos(r * DEG), to }));
  }
  private async loadField(f: Field) {
    f.pending = true;
    try {
      const response = await fetch(this.base + 'fields/' + f.id + '.bin');
      if (response.ok) {
        f.s = this.hide(unpack(new Uint32Array(await response.arrayBuffer())));
        this.news = true;
      }
    } catch { /* Keep the Tycho tile if the field is unavailable. */ }
  }
  /** Close pairs the surveys blend together are drawn by hand, so their catalogue stars are left out. */
  private hide(s: Stars) { const v = new THREE.Vector3(); for (let i = 0; i < s.mag.length / 2; i++) if (this.hidden(v.fromArray(s.pos, i * 3))) s.mag[i * 2] = 40; return s; }
  private async fetch(id: string, band: number, col: number, t: Tile) {
    try {
      const r = await fetch(`${this.base}sky/${id}.bin`); if (!r.ok) return; const d = new DataView(await r.arrayBuffer()), n = d.byteLength / 6, s = make(n), w = 360 / across(band); let k = 0;
      for (let i = 0; i < n; i++) { const o = i * 6, m = SPLIT + d.getUint8(o + 4) / 60; put(s, i, (col + (d.getUint16(o, true) + 0.5) / 65536) * w, band * 10 - 90 + (d.getUint16(o + 2, true) + 0.5) / 6553.6, m, d.getUint8(o + 5) / 85 - 0.5); if (m < 11) k++; }
      const area = w * (Math.sin((band * 10 - 80) * DEG) - Math.sin((band * 10 - 90) * DEG)) / DEG; t.s = this.hide(s); t.dens = k / area; this.news = true;
    } catch { this.got.delete(id); }
  }
  /** Asks for the tiles within `reach` degrees. True when what is loaded has changed since the last time. */
  want(dir: THREE.Vector3, reach: number, limit: number) {
    if (limit <= SPLIT) return false; const dec = Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1)) / DEG, ra = (Math.atan2(dir.y, dir.x) / DEG + 360) % 360, ids: string[] = []; this.n++;
    for (const f of this.fields) {
      if (!f.pending && f.dir.dot(dir) > Math.cos((reach + f.r) * DEG)) void this.loadField(f);
    }
    for (let b = Math.max(0, Math.floor((dec + 90 - reach) / 10)); b <= Math.min(17, Math.floor((dec + 90 + reach) / 10)); b++) {
      const n = across(b), w = 360 / n, top = Math.min(89.99, Math.max(Math.abs(dec - reach), Math.abs(dec + reach))), half = Math.min(180, top > 89 ? 180 : reach / Math.cos(top * DEG)); for (let c = Math.floor((ra - half) / w); c <= Math.floor((ra + half) / w); c++) { const id = `${b}-${((c % n) + n) % n}`; if (!ids.includes(id)) ids.push(id); }
    }
    for (const id of ids) { let t = this.got.get(id); if (!t) { this.got.set(id, t = { s: null, dens: 0, used: this.n }); const [b, c] = id.split('-').map(Number); void this.fetch(id, b, c, t); } t.used = this.n; }
    if (this.got.size > 60) for (const [id, t] of [...this.got].sort((a, b) => a[1].used - b[1].used).slice(0, this.got.size - 50)) if (t.used < this.n) this.got.delete(id);
    const key = ids.join(), f = this.news || key !== this.shown; this.news = false; this.shown = key; return f;
  }
  /** Copies every star within `reach` degrees and brighter than `limit`. Returns how many. */
  gather(dir: THREE.Vector3, reach: number, limit: number, P: Float32Array, M: Float32Array, C: Float32Array) {
    // Prefer the deeper field in overlaps. Keep Tycho stars until Gaia arrives.
    const near = this.fields.filter(f => f.s && f.dir.dot(dir) > Math.cos((reach + f.r) * DEG)).sort((a,b) => b.to - a.to);
    const covered: Field[] = [], point = new THREE.Vector3();
    const cos = Math.cos(reach * DEG); let k = 0; const add = (s: Stars) => { const { pos, mag, col } = s; for (let i = 0, n = mag.length / 2; i < n && k < CAP; i++) { const m = mag[i * 2], x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (m > limit || x * dir.x + y * dir.y + z * dir.z < cos) continue; point.set(x,y,z); if (covered.some(f => f.dir.dot(point) > f.cos)) continue; P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; M[k * 2] = m; M[k * 2 + 1] = 0; C[k * 3] = col[i * 3]; C[k * 3 + 1] = col[i * 3 + 1]; C[k * 3 + 2] = col[i * 3 + 2]; k++; } };
    for (const f of near) { add(f.s!); covered.push(f); }
    for (const t of this.got.values()) if (t.s && t.used === this.n) add(t.s);
    if (limit < DEEP) return k;
    // below the survey: as many as there should be, given how many brighter stars are there. Seeded by place, so they never move
    const dec = Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1)) / DEG, ra = (Math.atan2(dir.y, dir.x) / DEG + 360) % 360, v = new THREE.Vector3();
    for (let di = Math.floor(dec - reach); di <= dec + reach; di++) {
      if (di < -90 || di > 89) continue; const cd = Math.max(0.01, Math.cos((di + 0.5) * DEG)), nra = Math.max(1, Math.round(360 * cd)), span = Math.min(nra / 2, Math.ceil(reach / cd * nra / 360) + 1), c0 = Math.floor(ra / 360 * nra), band = Math.floor((di + 90) / 10);
      for (let q = -Math.ceil(span); q <= Math.ceil(span); q++) {
        const ci = ((c0 + q) % nra + nra) % nra, centre = vec((ci + 0.5) / nra * 360, di + 0.5); if (centre.angleTo(dir) > (reach + 0.75) * DEG) continue; const t = this.got.get(`${band}-${Math.min(across(band) - 1, Math.floor((ci + 0.5) / nra * across(band)))}`), dens = t?.s ? t.dens : 22, r = rng(Math.floor(hash2(ci, di, 5) * 1e9)), n = Math.floor(dens * 10 ** (0.40 * 4.4) * (0.85 + 0.3 * r()));
        for (let i = 0; i < n && k < CAP; i++) { const a = r(), d = r(), u = r(), h = r(), m = 15.4 + Math.log10(Math.max(u, 1e-5)) / 0.40; if (m < DEEP || m > limit) continue; v.copy(vec((ci + a) / nra * 360, di + d)); if (v.dot(dir) < cos || near.some((f) => m < f.to && f.dir.dot(v) > f.cos)) continue; P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z; M[k * 2] = m; M[k * 2 + 1] = 0; bvColor(0.25 + h * h * 1.3, C, k * 3); k++; }
      }
    }
    return k;
  }
}
