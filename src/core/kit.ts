import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type Rot = [number, number, number];
const ZERO: Rot = [0, 0, 0];

/** Collects many small shapes and bakes them into one mesh per material. */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private stack = [new THREE.Matrix4()];
  add(m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, r: Rot = ZERO, s: number | Rot = 1) {
    let c = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
    c.clearGroups();
    const S = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    c.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), S).premultiply(this.stack[this.stack.length - 1]));
    if (!this.parts.has(m)) this.parts.set(m, []);
    this.parts.get(m)!.push(c); return this;
  }
  /** Everything added inside `f` is placed relative to this frame. */
  at(x: number, y: number, z: number, r: Rot, f: () => void) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1));
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m)); f(); this.stack.pop(); return this;
  }
  build(shadow = true) {
    const o = new THREE.Group();
    for (const [m, gs] of this.parts) { const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.castShadow = shadow && !m.transparent; mesh.receiveShadow = true; o.add(mesh); }
    return o;
  }
}

/** Projects UVs in metres so textures keep one scale on every box. */
export function metricUV(g: THREE.BufferGeometry, tile: number, turn = false) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ax > ay && ax > az) { u = p.getZ(i); v = p.getY(i); } else if (ay > az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = (turn ? v : u) / tile; uv[i * 2 + 1] = (turn ? u : v) / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
export const box = (w: number, h: number, d: number, tile = 0, turn = false) => { const g = new THREE.BoxGeometry(w, h, d); return tile ? metricUV(g, tile, turn) : g; };
export const rbox = (w: number, h: number, d: number, r = 0.004, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r0: number, r1: number, h: number, seg = 32, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open);
/** Cylinder with chamfered rims, which catch light the way machined parts do. */
export function puck(r: number, h: number, bevel = 0.0015, seg = 40) {
  const y = h / 2, b = Math.min(bevel, r / 2, h / 2);
  return turned([[0, -y], [r - b, -y], [r, -y + b], [r, y - b], [r - b, y], [0, y]], seg);
}
/** Lathe with hard edges between profile segments. Points are [radius, y], bottom to top on the outside. */
export function turned(profile: [number, number][], seg = 48) {
  const gs: THREE.BufferGeometry[] = [];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i]; if (a[0] === b[0] && a[1] === b[1]) continue;
    gs.push(new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], seg).toNonIndexed());
  }
  return mergeGeometries(gs);
}
/** Knurled grip: a cylinder with real ridges. */
export function knurl(r: number, h: number, n = 36, depth = 0.0012) {
  const s = new THREE.Shape(); const N = n * 2;
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, R = i % 2 ? r - depth : r; i ? s.lineTo(Math.cos(a) * R, Math.sin(a) * R) : s.moveTo(R, 0); }
  const b = Math.min(h * 0.12, 0.0015);
  return new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -(h - 2 * b) / 2).rotateX(-Math.PI / 2);
}
export function tube(points: [number, number, number][], r: number, seg = 40, rad = 8) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, rad);
}
export const extrude = (pts: [number, number][], depth: number, bevel = 0.002) => {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
  return new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).translate(0, 0, -depth / 2 + bevel);
};
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!);
  const t = new THREE.CanvasTexture(e); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
