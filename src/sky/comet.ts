/**
 * A comet drawn from its real orbit. The dust tail is worked out, not painted: grains let go over the past five weeks each follow their
 * own path, pushed away by sunlight, and the tail is where they are tonight. That gives it the right length, curve and direction.
 */
import * as THREE from 'three';
import { cometAt, COMETS, days, drift, LIFT, type Comet } from './orbits';
import { SITE, type Ephemeris } from './ephem';

const AGES = 34, PUSH = 16, SQ = (180 / Math.PI * 3600) ** 2;
/** Nanolamberts from magnitudes per square arcsecond. */
const nl = (m: number) => 34.08 * Math.exp(20.7233 - 0.92104 * m);
export class CometSky {
  group = new THREE.Group(); gain = { value: 1 }; /** the bright middle, drawn with the stars: J2000 direction and magnitude, or null */ head: { dir: THREE.Vector3; mag: number } | null = null; name = '';
  private at = 0; private geo = new THREE.BufferGeometry(); private mesh: THREE.Mesh;
  constructor() {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uGain: this.gain },
      vertexShader: `attribute vec4 aB; attribute vec2 aAt; varying vec4 vB; varying vec2 vAt; varying float vAlt; ${LIFT(SITE.height)} void main(){ vB = aB; vAt = aAt; vec3 w = lift(normalize(mat3(modelMatrix)*position)); vAlt = w.y; gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*w*1000.0,1.0); }`,
      // aAt.x above zero marks the round glow at the head, where aAt is the place across it
      fragmentShader: `varying vec4 vB; varying vec2 vAt; varying float vAlt; uniform float uGain; void main(){ float b = vB.a; if (vAt.x > -5.0) { float r = length(vAt); if (r > 1.0) discard; b *= (1.0/max(r,0.02)-1.0)*(1.0-r); } float X = 1.0/(max(vAlt,0.0)+0.05); b *= exp(-0.16*max(X-1.0,0.0))*smoothstep(-0.01,0.01,vAlt); gl_FragColor = vec4(vB.rgb*b*uGain,1.0); }` });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.group.add(this.mesh); this.group.visible = false;
  }
  update(e: Ephemeris) {
    if (Math.abs(e.ms - this.at) < 600e3) return; this.at = e.ms; const d = days(e.ms), c = COMETS.find((x) => Math.abs(d + 2451545 - x.T) < 120); this.head = null; this.name = c?.name ?? ''; this.group.visible = !!c; if (c) this.build(c, d, e.earth);
  }
  private build(c: Comet, d: number, earth: THREE.Vector3) {
    const P: number[] = [], B: number[] = [], A: number[] = [], I: number[] = [], now = cometAt(c, d), geo = now.r.clone().sub(earth), dist = geo.length(), sun = now.r.length(), mag = c.m0 + 5 * Math.log10(dist) + c.k * Math.log10(sun), dir = geo.clone().normalize(); this.head = { dir, mag: mag + 1.6 };
    const put = (v: THREE.Vector3, rgb: number[], b: number, x = -9, y = -9) => { P.push(v.x, v.y, v.z); B.push(...rgb, b); A.push(x, y); return P.length / 3 - 1; };
    // the coma: a round glow that fades as one over the distance, as gas flowing out evenly does
    const east = new THREE.Vector3(0, 0, 1).cross(dir).normalize(), north = dir.clone().cross(east), R = 0.0018 / dist * 0.7, b0 = nl(mag + 0.4 + 2.5 * Math.log10(Math.PI / 3 * R * R * SQ)); { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => put(dir.clone().addScaledVector(east, x * R).addScaledVector(north, y * R), [0.86, 1, 0.84], b0, x, y)); I.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
    // the dust tail: a sheet of grains, older ones further along it, smaller ones further out
    const age = (i: number) => 38 * (i / (AGES - 1)) ** 1.7 + 0.02, push = (j: number) => 0.0025 * (1.6 / 0.0025) ** (j / (PUSH - 1)), at: THREE.Vector3[][] = [], light: number[][] = [];
    for (let i = 0; i < AGES; i++) { const s = cometAt(c, d - age(i)), out = s.r.length() ** -3.2; at.push([]); light.push([]); for (let j = 0; j < PUSH; j++) { const p = drift(s.r, s.v, push(j), age(i)), r2 = p.lengthSq(); at[i].push(p.sub(earth).normalize()); const x = j / (PUSH - 1); light[i].push(out / r2 * Math.sin(Math.PI * Math.min(1, x * 1.1 + 0.06)) ** 1.5); } }
    const cell: number[][] = []; let sum = 0; for (let i = 0; i < AGES - 1; i++) { cell.push([]); for (let j = 0; j < PUSH - 1; j++) { const l = (light[i][j] + light[i + 1][j] + light[i][j + 1] + light[i + 1][j + 1]) / 4 * (age(i + 1) - age(i)); sum += l; const a = at[i][j], u = at[i + 1][j + 1].clone().sub(a), v = at[i + 1][j].clone().sub(at[i][j + 1]), area = u.cross(v).length() / 2; cell[i].push(l / (area + (0.00025 + 0.012 * a.distanceTo(dir)) ** 2)); } }
    const total = nl(mag - 0.5) / SQ / sum, base = P.length / 3, near = (i: number, j: number) => { let s = 0, n = 0; for (const a of [i - 1, i]) for (const b of [j - 1, j]) if (cell[a]?.[b] !== undefined) { s += cell[a][b]; n++; } return s / n; };
    for (let i = 0; i < AGES; i++) for (let j = 0; j < PUSH; j++) { const edge = Math.min(1, (PUSH - 1 - j) / 2.5) * Math.min(1, j / 1.5) * Math.min(1, (AGES - 1 - i) / 6); put(at[i][j], [1, 0.9, 0.72], near(i, j) * total * edge); }
    for (let i = 0; i < AGES - 1; i++) for (let j = 0; j < PUSH - 1; j++) { const a = base + i * PUSH + j; I.push(a, a + 1, a + PUSH, a + 1, a + PUSH + 1, a + PUSH); }
    // the gas tail: thin, straight and blue, pointing away from the Sun
    const away = now.r.clone().normalize(), n = 14, first = P.length / 3; for (let i = 0; i <= n; i++) { const s = 0.17 * i / n, p = now.r.clone().addScaledVector(away, s).sub(earth).normalize(), q = now.r.clone().addScaledVector(away, s + 0.01).sub(earth).normalize(), w = p.clone().cross(q).normalize(), wide = 0.0007 + s * 0.05, b = 15 * (sun < 1 ? 1 : 0.3) * 10 ** (-0.4 * (mag - 3)) * Math.exp(-i / n * 2.6) * (1 - i / n) * Math.min(1, i / 1.5); for (const k of [-1, 0, 1]) put(p.clone().addScaledVector(w, k * wide), [0.55, 0.8, 1.5], k ? 0 : b); if (i) { const a = first + i * 3; for (const k of [0, 1]) I.push(a + k, a + k + 1, a - 3 + k, a + k + 1, a - 2 + k, a - 3 + k); } }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.geo.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); this.geo.setAttribute('aAt', new THREE.Float32BufferAttribute(A, 2)); this.geo.setIndex(I);
  }
}
