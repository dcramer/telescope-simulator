import * as THREE from 'three';
import { DEG, fbm } from '../core/noise';
import { canvasTex, Kit, puck, turned } from '../core/kit';
import { mats } from '../gear/materials';
import { SITE } from '../sky/ephem';

export type Pose = 'grip' | 'pinch' | 'flat' | 'point' | 'loose';
type P3 = [number, number, number];
/** A right hand: wrist at the origin, fingers along -Z, palm facing -Y, thumb on the -X side. */
const KNUCKLE: P3[] = [[-0.031, 0.002, -0.086], [-0.0105, 0.004, -0.091], [0.0105, 0.003, -0.087], [0.0295, 0, -0.078]];
const BONES: P3[] = [[0.043, 0.026, 0.02], [0.047, 0.029, 0.021], [0.043, 0.027, 0.021], [0.034, 0.021, 0.018]];
const POSES: Record<Pose, { curl: P3[]; splay: number[]; thumb: P3[] }> = {
  grip: { curl: [[38, 58, 42], [42, 62, 44], [46, 64, 44], [50, 64, 44]], splay: [-3, -1, 1, 4], thumb: [[-0.55, -0.62, -0.56], [-0.1, -0.72, -0.68], [0.42, -0.58, -0.7]] },
  pinch: { curl: [[44, 44, 24], [47, 50, 28], [56, 62, 36], [62, 66, 40]], splay: [-1, 0, 1, 3], thumb: [[-0.5, -0.66, -0.56], [-0.02, -0.58, -0.82], [0.24, -0.36, -0.9]] },
  flat: { curl: [[10, 16, 12], [8, 15, 12], [11, 17, 12], [15, 20, 14]], splay: [-7, -2, 3, 9], thumb: [[-0.78, -0.22, -0.58], [-0.66, -0.12, -0.74], [-0.5, -0.1, -0.86]] },
  loose: { curl: [[20, 30, 20], [27, 36, 24], [33, 40, 26], [38, 42, 28]], splay: [-3, 0, 2, 5], thumb: [[-0.6, -0.44, -0.66], [-0.3, -0.42, -0.86], [-0.06, -0.38, -0.92]] },
  point: { curl: [[6, 9, 6], [66, 82, 46], [70, 84, 46], [72, 84, 46]], splay: [0, 0, 1, 3], thumb: [[-0.42, -0.72, -0.55], [0.15, -0.6, -0.79], [0.66, -0.3, -0.69]] },
};
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

function field(pose: Pose) {
  type Cap = { a: P3; b: P3; ra: number; rb: number }; const P = POSES[pose], palm: Cap[] = [], fingers: Cap[][] = [], cap = (a: P3, b: P3, ra: number, rb: number): Cap => ({ a, b, ra, rb });
  KNUCKLE.forEach((k, i) => { palm.push(cap([k[0] * 0.55, 0, -0.008], k, 0.0145, 0.0122)); });
  palm.push(cap([-0.009, 0, 0.055], [-0.009, 0, -0.012], 0.0205, 0.019), cap([0.009, 0, 0.055], [0.009, 0, -0.012], 0.0205, 0.019), cap([-0.014, -0.009, -0.02], [-0.022, -0.012, -0.045], 0.0135, 0.0125), cap([0.017, -0.009, -0.02], [0.022, -0.008, -0.052], 0.0125, 0.011));
  KNUCKLE.forEach((k, i) => { let p = k, a = 0; const f: Cap[] = [], s = P.splay[i] * DEG; BONES[i].forEach((l, j) => { a += P.curl[i][j] * DEG; const q: P3 = [p[0] + Math.sin(s) * Math.cos(a) * l, p[1] - Math.sin(a) * l, p[2] - Math.cos(a) * Math.cos(s) * l], r = (i === 3 ? 0.0082 : 0.0092); f.push(cap(p, q, r - j * 0.0005, r - (j + 1) * 0.0005)); p = q; }); fingers.push(f); });
  { let p: P3 = [-0.018, -0.008, -0.022]; const f: Cap[] = []; [0.042, 0.031, 0.024].forEach((l, j) => { const d = P.thumb[j], n = Math.hypot(...d), q: P3 = [p[0] + d[0] / n * l, p[1] + d[1] / n * l, p[2] + d[2] / n * l]; f.push(cap(p, q, 0.0138 - j * 0.0016, 0.0118 - j * 0.0014)); p = q; }); fingers.push(f); }
  const dist = (c: Cap, x: number, y: number, z: number) => { const bx = c.b[0] - c.a[0], by = c.b[1] - c.a[1], bz = c.b[2] - c.a[2], px = x - c.a[0], py = y - c.a[1], pz = z - c.a[2]; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t; return Math.sqrt(dx * dx + dy * dy + dz * dz) - (c.ra + (c.rb - c.ra) * t); };
  const all = [...palm, ...fingers.flat()], lo = [1, 1, 1], hi = [-1, -1, -1]; for (const c of all) for (const e of [c.a, c.b]) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e[i] - 0.027); hi[i] = Math.max(hi[i], e[i] + 0.027); }
  const d = (x: number, y: number, z: number) => {
    let m = 1; for (const c of palm) m = smin(m, dist(c, x, y, z), 0.015); m = Math.max(m, z - 0.056);
    let out = m; for (const f of fingers) { let q = 1; for (const c of f) q = smin(q, dist(c, x, y, z), 0.005); out = smin(out, q, q < m ? 0.007 : 0.007); }
    if (z > 0.004) out -= 0.0007 * Math.sin(Math.atan2(y, x) * 34) * Math.min(1, (z - 0.004) / 0.008); return out - 0.0007; // ribbed cuff
  };
  return { d, lo, hi };
}
/** Surface nets: one smooth vertex in every cell the surface passes through. */
function mesh(pose: Pose) {
  const { d, lo, hi } = field(pose), h = 0.0027, nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, v = new Float32Array(nx * ny * nz), I = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[I(i, j, k)] = d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const id = new Int32Array(v.length).fill(-1), pos: number[] = [], idx: number[] = [], E: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const c = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => v[I(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]); let n = 0, x = 0, y = 0, z = 0; for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const t = c[a] / (c[a] - c[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; } if (n) { id[I(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h); } }
  const quad = (a: number, b: number, c: number, e: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || e < 0) return; if (flip) idx.push(a, c, b, a, e, c); else idx.push(a, b, c, a, c, e); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = v[I(i, j, k)] < 0; if (s !== v[I(i + 1, j, k)] < 0) quad(id[I(i, j - 1, k - 1)], id[I(i, j, k - 1)], id[I(i, j, k)], id[I(i, j - 1, k)], !s); if (s !== v[I(i, j + 1, k)] < 0) quad(id[I(i - 1, j, k - 1)], id[I(i - 1, j, k)], id[I(i, j, k)], id[I(i, j, k - 1)], !s); if (s !== v[I(i, j, k + 1)] < 0) quad(id[I(i - 1, j - 1, k)], id[I(i, j - 1, k)], id[I(i, j, k)], id[I(i - 1, j, k)], !s); }
  const nor: number[] = [], uv: number[] = [], col: number[] = [], e = 0.0012; for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2], a = d(x + e, y, z) - d(x - e, y, z), b = d(x, y + e, z) - d(x, y - e, z), c = d(x, y, z + e) - d(x, y, z - e), l = Math.hypot(a, b, c) || 1; nor.push(a / l, b / l, c / l); uv.push(Math.abs(a / l) > 0.75 ? y / 0.03 : x / 0.03, z / 0.03); const grip = b / l < -0.35 && z < -0.02 ? 0.55 : 1, w = 0.86 + 0.28 * fbm(x * 9 + 3, z * 9 + 3, 8, 8, 3, 4); col.push(w * grip, w * grip, w * grip); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
const knit = () => canvasTex(128, 128, (c) => { c.fillStyle = '#8a8a8a'; c.fillRect(0, 0, 128, 128); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const g = c.createLinearGradient(x * 8, 0, x * 8 + 8, 0); g.addColorStop(0, '#333'); g.addColorStop(0.5, '#eee'); g.addColorStop(1, '#333'); c.strokeStyle = g; c.lineWidth = 3; c.beginPath(); c.moveTo(x * 8, y * 8); c.lineTo(x * 8 + 4, y * 8 + 5); c.lineTo(x * 8 + 8, y * 8); c.stroke(); } });
/** Creases in the cloth: sharp slanted ridges, closest together near the wrist where the sleeve bunches up. */
function folds(u: number, t: number) { const w = fbm(u, t, 3, 5, 3, 6) - 0.5, ridge = (k: number, s: number) => 1 - Math.abs(2 * fbm(u, (t + 0.05 * Math.sin(u * 6.283 + s) + w * 0.06) % 1, 2, k, 2, s) - 1); return 0.0042 * ridge(17, 3) ** 6 * (1.15 - t) + 0.003 * ridge(9, 8) ** 5 + 0.006 * w; }
function sleeve() {
  const n = 96, m = 130, pos: number[] = [], uv: number[] = [], idx: number[] = []; for (let j = 0; j <= m; j++) { const t = j / m, z = 0.043 + t * 0.44, base = 0.0365 + 0.03 * Math.pow(t, 0.7) + (t < 0.045 ? -0.002 : 0) + 0.004 * Math.exp(-(((t - 0.075) / 0.02) ** 2)); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, f = t < 0.05 ? 0.0008 * Math.sin(a * 40) : folds(i / n, t) * Math.min(1, (t - 0.05) * 9), r = base + f; pos.push(Math.cos(a) * r, Math.sin(a) * r * 0.92 - t * 0.012, z); uv.push(i / n * 9, t * 14); } }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

class Arm {
  root = new THREE.Group(); hands = {} as Record<Pose, THREE.Mesh>; pos = new THREE.Vector3(); quat = new THREE.Quaternion();
  /** A resting arm is drawn smaller and closer. It looks the same, but it cannot poke into a wall you stand against. */
  private near = 0;
  private from = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; private t = 1; private key = 'off'; pose: Pose = 'flat';
  constructor(geos: Record<Pose, THREE.BufferGeometry>, sl: THREE.BufferGeometry, glove: THREE.Material, coat: THREE.Material, public side: 1 | -1) {
    const m = new THREE.Group(); m.scale.x = side; for (const k of Object.keys(geos) as Pose[]) { const h = this.hands[k] = new THREE.Mesh(geos[k], glove); h.receiveShadow = true; m.add(h); } const s = new THREE.Mesh(sl, coat); s.receiveShadow = true; m.add(s); this.root.add(m); this.root.visible = false; this.rest(this.pos, this.quat);
  }
  private rest(p: THREE.Vector3, q: THREE.Quaternion) { p.set(this.side * 0.3, -0.62, -0.1); q.setFromEuler(new THREE.Euler(0.5, this.side * 0.2, 0)); }
  /** Move towards a place in front of the camera. A new `key` starts a fresh, smooth reach; the same key follows exactly. */
  aim(key: string, dt: number, p?: THREE.Vector3, q?: THREE.Quaternion, pose: Pose = 'flat', len = 0.24) {
    const near = key === 'rest' ? 1 : 0; this.near += (near - this.near) * (1 - Math.exp(-dt * 12));
    if (key !== this.key) { this.key = key; this.from.p.copy(this.pos); this.from.q.copy(this.quat); this.t = 0; } if (p) this.pose = pose; const tp = p ?? new THREE.Vector3(), tq = q ?? new THREE.Quaternion(); if (!p) this.rest(tp, tq);
    this.t = Math.min(1, this.t + dt / len); const s = this.t * this.t * (3 - 2 * this.t); this.pos.lerpVectors(this.from.p, tp, s); this.quat.slerpQuaternions(this.from.q, tq, s); { const k = 1 - 0.55 * this.near; this.root.position.copy(this.pos).multiplyScalar(k); this.root.scale.setScalar(k); } this.root.quaternion.copy(this.quat); this.root.visible = !!p || this.t < 1; for (const k of Object.keys(this.hands) as Pose[]) this.hands[k].visible = k === this.pose;
  }
}
/** Your two arms, in front of the camera, and the watch on the left one. */
export class Arms {
  group = new THREE.Group(); right: Arm; left: Arm; private face: THREE.CanvasTexture; private ctx: CanvasRenderingContext2D; private shown = '';
  constructor() {
    const geos = Object.fromEntries((Object.keys(POSES) as Pose[]).map((p) => [p, mesh(p)])) as Record<Pose, THREE.BufferGeometry>, bump = knit(); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.colorSpace = THREE.NoColorSpace;
    const glove = new THREE.MeshStandardMaterial({ color: 0x4c5358, roughness: 0.95, vertexColors: true, bumpMap: bump, bumpScale: 0.7 }), coat = new THREE.MeshStandardMaterial({ color: 0x2b3f38, roughness: 0.82, side: THREE.DoubleSide, bumpMap: bump, bumpScale: 0.25 }), sl = sleeve();
    this.right = new Arm(geos, sl, glove, coat, 1); this.left = new Arm(geos, sl, glove, coat, -1); this.group.add(this.right.root, this.left.root);
    // the watch: worn over the cuff, twelve o'clock on the side away from you when you raise your arm
    const M = mats(), k = new Kit(); k.at(0, 0.0232, 0.026, [0, 0, 0], () => { k.add(M.black, puck(0.0215, 0.011, 0.002, 56)); k.add(M.steel, turned([[0.0182, 0.0055], [0.0212, 0.0055], [0.0212, 0.0075], [0.0195, 0.0088], [0.0182, 0.0078]], 56)); for (const z of [-0.012, 0.012]) k.add(M.steel, puck(0.0021, 0.005, 0.0006, 14), -0.0225, 0, z, [0, 0, Math.PI / 2]); });
    k.add(M.rubber, strap()); this.left.root.add(k.build(false)); const c = document.createElement('canvas'); c.width = c.height = 256; this.ctx = c.getContext('2d')!; this.face = new THREE.CanvasTexture(c); this.face.colorSpace = THREE.SRGBColorSpace; this.face.anisotropy = 8;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.0184, 48), new THREE.MeshBasicMaterial({ map: this.face, color: new THREE.Color(0.55, 0.55, 0.55) })); dial.position.set(0, 0.0296, 0.026); dial.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0))); this.left.root.add(dial);
    // a compass ring turns round the time. N is magnetic north, and the star is true north, as on the compass in the shed
    const rc = document.createElement('canvas'); rc.width = rc.height = 512; const x = rc.getContext('2d')!; x.translate(256, 256); x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 72; i++) { x.save(); x.rotate(i * 5 * DEG); x.strokeStyle = i % 6 ? '#7c1a10' : '#d8351f'; x.lineWidth = i % 6 ? 3 : 5; if (i % 18) { x.beginPath(); x.moveTo(0, -246); x.lineTo(0, i % 6 ? -232 : -222); x.stroke(); } x.restore(); }
    for (const [i, l] of ['N', 'E', 'S', 'W'].entries()) { x.save(); x.rotate(i * 90 * DEG); x.fillStyle = i ? '#d8351f' : '#ffb39a'; x.font = `700 ${i ? 46 : 58}px "B612"`; x.fillText(l, 0, -216); x.restore(); }
    x.save(); x.rotate(-SITE.magnetic * DEG); x.fillStyle = '#ffe2b0'; x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 22, a = i * 36 * DEG; x.lineTo(Math.sin(a) * r, -164 - Math.cos(a) * r); } x.fill(); x.restore();
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = 8; this.ring = new THREE.Mesh(new THREE.CircleGeometry(0.0184, 48), new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, color: new THREE.Color(0.62, 0.62, 0.62) })); this.ring.position.z = 0.0002; dial.add(this.ring);
  }
  private ring!: THREE.Mesh;
  /** Turns the compass ring for the way you face. `yaw` is 0 facing true north and grows as you turn left. */
  heading(yaw: number) { this.ring.rotation.z = -(yaw + SITE.magnetic * DEG); }
  /** Redraws the watch when the minute changes. */
  time(hm: string, day: string) {
    const s = hm + day; if (s === this.shown) return; this.shown = s; const c = this.ctx; c.fillStyle = '#080404'; c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#ff4a30'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 48px "B612"'; c.fillText(hm, 128, 124, 134); c.fillStyle = '#d8351f'; c.font = '700 21px "B612"'; c.fillText(day, 128, 160, 96); this.face.needsUpdate = true;
  }
}
function strap() { const s = new THREE.Shape(); s.absellipse(0, 0, 0.0325, 0.0245, 0, Math.PI * 2, false, 0); const h = new THREE.Path(); h.absellipse(0, 0, 0.0305, 0.0225, 0, Math.PI * 2, true, 0); s.holes.push(h); return new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, 0.017); }
