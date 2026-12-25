/** Traces the light stored in public/data/yard-light.bin. Run by tools/bake-light.mjs in a browser; not part of the game. */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GRID as G } from './traced';
import type { Yard } from './yard';

type Lamp = { p: THREE.Vector3; decay: number; far: number; layer: number; spot?: { d: THREE.Vector3; c0: number; c1: number } };
const avg = new Map<THREE.Texture, THREE.Color>();
function mean(t: THREE.Texture) {
  let c = avg.get(t); if (c) return c; const im = t.image as any; let d: ArrayLike<number>;
  if (im.data) d = im.data; else { const k = document.createElement('canvas'); k.width = k.height = 32; const x = k.getContext('2d')!; x.drawImage(im, 0, 0, 32, 32); d = x.getImageData(0, 0, 32, 32).data; }
  let r = 0, g = 0, b = 0, n = 0; const st = Math.max(4, Math.floor(d.length / 4 / 4096) * 4); for (let i = 0; i < d.length; i += st) { if (d[i + 3] < 100) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } c = new THREE.Color(r / n / 255, g / n / 255, b / n / 255); if (t.colorSpace === THREE.SRGBColorSpace) c.convertSRGBToLinear(); avg.set(t, c); return c;
}
export async function bake(yard: Yard, rays = 128, log: (s: string) => void = () => {}) {
  // one big triangle soup, with the reflectance of each triangle
  const pos: number[] = [], alb: number[] = [], leafy: number[] = [], v = new THREE.Vector3(), im = new THREE.Matrix4(); yard.group.updateMatrixWorld(true);
  yard.group.traverseVisible((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m.geometry as any).isInstancedBufferGeometry) return; const mat = m.material as THREE.MeshStandardMaterial; if (Array.isArray(mat) || (mat.transparent && !mat.alphaTest) || (mat as any).isShaderMaterial) return;
    m.geometry.computeBoundingSphere(); const bs = m.geometry.boundingSphere!; if (bs.radius > 80) return; const lit = !!(mat as any).isMeshStandardMaterial || !!(mat as any).isMeshLambertMaterial; const c = mat.color ? mat.color.clone() : new THREE.Color(0); if (mat.map) c.multiply(mean(mat.map)); const a = lit ? Math.min(0.8, c.r * 0.3 + c.g * 0.55 + c.b * 0.15) : 0;
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, inst = (m as any).isInstancedMesh ? (m as unknown as THREE.InstancedMesh) : null;
    for (let k = 0; k < (inst ? inst.count : 1); k++) { const M = m.matrixWorld.clone(); if (inst) { inst.getMatrixAt(k, im); M.multiply(im); } for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M); pos.push(v.x, v.y, v.z); if (i % 3 === 2) { alb.push(inst ? 0.09 : a); leafy.push(inst ? 1 : 0); } } }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const bvh = new MeshBVH(geo, { indirect: true }), P = geo.attributes.position; log(`${alb.length} triangles`);
  const lamps: Lamp[] = [...yard.strings.map((l) => ({ p: l.position.clone(), decay: l.decay, far: l.distance, layer: 1 })), ...yard.porch.map((l) => ({ p: l.position.clone(), decay: l.decay, far: l.distance, layer: 2 })), { p: yard.lamp.position.clone().add(new THREE.Vector3(0, -0.12, 0)), decay: yard.lamp.decay, far: yard.lamp.distance, layer: 3, spot: { d: yard.lamp.target.position.clone().sub(yard.lamp.position).normalize(), c0: Math.cos(yard.lamp.angle), c1: Math.cos(yard.lamp.angle * (1 - yard.lamp.penumbra)) } }];
  const N = G.nx * G.ny * G.nz, dirs = Array.from({ length: rays }, (_, i) => { const y = 1 - (2 * i + 1) / rays, r = Math.sqrt(1 - y * y), a = i * 2.399963; return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); });
  const ray = new THREE.Ray(), nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), hp = new THREE.Vector3(), L = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // leaves let about half the light through
  const cast = (far: number) => { let gone = 0; for (let k = 0; k < 6; k++) { const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, far - gone); if (!h) return null; const f = h.faceIndex!; if (leafy[f] && rnd() < 0.5) { gone += h.distance + 0.02; ray.origin.addScaledVector(ray.direction, h.distance + 0.02); if (gone > far) return null; continue; } return { f, d: h.distance + gone, p: h.point }; } return null; };
  const cell = new Int32Array(N * rays).fill(-1), refl = new Float32Array(N * rays), hn = new Int8Array(N * rays * 3), rad = [0, 1, 2, 3].map(() => new Float32Array(N * rays)), bad = new Uint8Array(N);
  const idx = (x: number, y: number, z: number) => { const i = Math.round((x - G.x0) / G.s), j = Math.round((y - G.y0) / G.h), k = Math.round((z - G.z0) / G.s); return i < 0 || j < 0 || k < 0 || i >= G.nx || j >= G.ny || k >= G.nz ? -1 : (k * G.ny + j) * G.nx + i; };
  for (let k = 0; k < G.nz; k++) { for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) {
    const q = (k * G.ny + j) * G.nx + i, x = G.x0 + i * G.s, y = G.y0 + j * G.h, z = G.z0 + k * G.s; let back = 0; if (y < 0.02) { bad[q] = 1; continue; }
    for (let d = 0; d < rays; d++) {
      const s = q * rays + d; ray.origin.set(x, y, z); ray.direction.copy(dirs[d]); const h = cast(60); if (!h) { if (dirs[d].y > -0.02) rad[0][s] = 1; else rad[0][s] = 0.04; continue; }
      a.fromBufferAttribute(P, h.f * 3); b.fromBufferAttribute(P, h.f * 3 + 1); c.fromBufferAttribute(P, h.f * 3 + 2); nrm.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize(); if (nrm.dot(dirs[d]) > 0) { if (!leafy[h.f] && h.d < 1.2) back++; nrm.negate(); }
      hp.copy(h.p).addScaledVector(nrm, 0.012); refl[s] = alb[h.f]; hn[s * 3] = nrm.x * 127; hn[s * 3 + 1] = nrm.y * 127; hn[s * 3 + 2] = nrm.z * 127; cell[s] = idx(hp.x + nrm.x * 0.22, hp.y + nrm.y * 0.22, hp.z + nrm.z * 0.22);
      if (alb[h.f] > 0.01) for (const l of lamps) { L.subVectors(l.p, hp); const D = L.length(); if (D > l.far) continue; L.divideScalar(D); const cs = L.dot(nrm); if (cs <= 0) continue; let at = Math.max(D, 0.25) ** -l.decay * Math.max(0, 1 - (D / l.far) ** 4) ** 2 * cs; if (l.spot) at *= THREE.MathUtils.smoothstep(-L.dot(l.spot.d), l.spot.c0, l.spot.c1); if (at < 0.0015) continue; ray.origin.copy(hp); ray.direction.copy(L); if (!cast(D - 0.14)) rad[l.layer][s] += at * alb[h.f] / Math.PI; }
    }
    if (back > rays * 0.25) bad[q] = 1;
  } if (k % 8 === 0) { log(`${Math.round(k / G.nz * 100)}%`); await new Promise((r) => setTimeout(r)); } }
  // gather into four numbers per point, then let light bounce twice more using the points themselves
  const coef = [0, 1, 2, 3].map(() => new Float32Array(N * 4)), solve = (l: number, from: Float32Array | null) => { const o = new Float32Array(N * 4); for (let q = 0; q < N; q++) { if (bad[q]) continue; let A = 0, X = 0, Y = 0, Z = 0; for (let d = 0; d < rays; d++) { const s = q * rays + d; let r = rad[l][s]; const t = cell[s]; if (from && t >= 0) r += refl[s] * Math.max(0, from[t * 4 + 3] + (from[t * 4] * hn[s * 3] + from[t * 4 + 1] * hn[s * 3 + 1] + from[t * 4 + 2] * hn[s * 3 + 2]) / 127) * (l ? 1 / Math.PI : 1); A += r; X += r * dirs[d].x; Y += r * dirs[d].y; Z += r * dirs[d].z; } const w = (l ? Math.PI : 1) / rays; o[q * 4] = X * 2 * w; o[q * 4 + 1] = Y * 2 * w; o[q * 4 + 2] = Z * 2 * w; o[q * 4 + 3] = A * w; } fill(o); return o; };
  const fill = (o: Float32Array) => { const done = bad.map((x) => (x ? 0 : 1)); for (let pass = 0; pass < 4; pass++) { const now = done.slice(); for (let q = 0; q < N; q++) if (!done[q]) { const i = q % G.nx, j = Math.floor(q / G.nx) % G.ny, k = Math.floor(q / G.nx / G.ny); let n = 0; const t = [0, 0, 0, 0]; for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const I = i + dx, J = j + dy, K = k + dz; if (I < 0 || J < 0 || K < 0 || I >= G.nx || J >= G.ny || K >= G.nz) continue; const w = (K * G.ny + J) * G.nx + I; if (!done[w]) continue; n++; for (let e = 0; e < 4; e++) t[e] += o[w * 4 + e]; } if (n) { for (let e = 0; e < 4; e++) o[q * 4 + e] = t[e] / n; now[q] = 1; } } done.set(now); } };
  for (let l = 0; l < 4; l++) { let f = solve(l, null); for (let n = 0; n < 2; n++) f = solve(l, f); coef[l] = f; }
  const out = new Uint8Array(16 + N * 16), scale = new Float32Array(out.buffer, 0, 4); for (let l = 0; l < 4; l++) { const vals: number[] = []; for (let q = 0; q < N; q++) vals.push(coef[l][q * 4 + 3]); vals.sort((x, y) => x - y); const mx = scale[l] = Math.max(1e-6, vals[Math.floor(N * 0.9995)]); for (let q = 0; q < N; q++) { const A = coef[l][q * 4 + 3], o = 16 + (l * N + q) * 4; for (let e = 0; e < 3; e++) out[o + e] = Math.round(THREE.MathUtils.clamp(A > 1e-9 ? coef[l][q * 4 + e] / A / 2 * 0.5 + 0.5 : 0.5, 0, 1) * 255); out[o + 3] = Math.round(Math.sqrt(Math.min(1, A / mx)) * 255); } }
  log(`scales ${[...scale].map((x) => x.toFixed(4)).join(' ')}, buried points ${bad.reduce((n, x) => n + x, 0)}`); return out;
}
