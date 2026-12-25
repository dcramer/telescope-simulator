import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEG } from '../core/noise';
import { traced } from '../world/traced';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
/** Where the joint between two bones goes, bending towards `pole`. */
export function bendAt(a: THREE.Vector3, b: THREE.Vector3, la: number, lb: number, pole: THREE.Vector3) {
  const d = b.clone().sub(a), l = d.length() || 1e-4, n = d.divideScalar(l), c = Math.min(l, la + lb - 1e-4), x = Math.max(-la, Math.min(la, (la * la - lb * lb + c * c) / (2 * c))), h = Math.sqrt(Math.max(0, la * la - x * x)), p = pole.clone().addScaledVector(n, -pole.dot(n)); if (p.lengthSq() < 1e-6) p.set(0, 1, 0); return a.clone().addScaledVector(n, x * (l > la + lb ? l / (la + lb) : 1)).addScaledVector(p.normalize(), h);
}
/** The turn that points +X along `x` and +Y as near to `y` as it can. */
const facing = (x: THREE.Vector3, y: THREE.Vector3) => { const a = x.clone().normalize(), c = a.clone().cross(y); if (c.lengthSq() < 1e-8) c.set(0, 0, 1).cross(a); c.normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, c.clone().cross(a), c)); };
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** The model's own size, times this, puts its eyes at the height of the camera. */
const SIZE = 0.945, m = (x: number) => x * SIZE;
export const UPPER = m(0.2858), FORE = m(0.2709); const THIGH = m(0.399), SHIN = m(0.3967), ANKLE = m(0.102), CHAIN = m(0.626);
/** From the bones of a hand to the frame its poses are written in: fingers along -Z, palm facing -Y. The same for both hands. */
const HAND = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, -1, 0), V(-1, 0, 0)));
/** How a hand is held: how far each finger joint is bent (index to little), how far the fingers spread, and four turns of the thumb. All in degrees. */
export interface Fingers { curl: [number, number, number][]; splay: number[]; thumb: [number, number, number, number] }
export interface Reach { side: 1 | -1; hand: THREE.Vector3; quat: THREE.Quaternion; elbow: THREE.Vector3; pole: THREE.Vector3; share: number; fingers: number[] }

/**
 * Your own body, seen from the inside: one real model with bones. The spine hangs from your neck, the feet stay where they are put
 * and step when you move, and the arms follow the hands. The model comes from tools/build-body.py.
 */
export class Body {
  private heads: [THREE.Mesh, THREE.Material][] = []; private ghost: THREE.Material[] = [];
  /** Turns your head on for a mirror, and off again for your own eyes. */
  seen(on: boolean) { this.whole.value = on ? 1 : 0; this.heads.forEach(([m, face], i) => { this.ghost[i] ??= m.material as THREE.Material; m.material = on ? face : this.ghost[i]; }); }
  private whole = { value: 0 };
  group = new THREE.Group(); lean = V(); private bones: Record<string, THREE.Bone> = {}; private rest: Record<string, THREE.Quaternion> = {}; private own: Record<string, THREE.Quaternion> = {}; private at: Record<string, THREE.Vector3> = {}; private ahead: Record<string, THREE.Vector3> = {};
  private feet = [-1, 1].map((s) => ({ s, p: V(), from: V(), to: V(), yaw: 0, y0: 0, y1: 0, t: 1 })); private yaw = 0; private placed = false; private last = V(); private speed = V(); private twist = { L: 0, R: 0 };
  static async load(url: string) { return new Body((await new GLTFLoader().loadAsync(url)).scene); }
  constructor(model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    model.traverse((o) => { const b = o as THREE.Bone; if (b.isBone) { const n = b.name.replace(/^Bip01[ _]/, '').replace(/[ _]/g, ''); this.bones[n] = b; this.own[n] = b.quaternion.clone(); this.at[n] = b.position.clone(); this.rest[n] = b.getWorldQuaternion(Q()); this.ahead[n] = Z.clone().applyQuaternion(this.rest[n].clone().invert()); } });
    model.traverse((o) => { const s = o as THREE.Mesh; if (!s.isMesh) return; s.frustumCulled = false; s.castShadow = true; const head = s.name.startsWith('head');
      // your head only casts a shadow: you look out from inside it
      if (head) { const f = s.material as THREE.MeshStandardMaterial; f.metalness = 0; if (f.name.startsWith('hair')) { f.transparent = false; f.alphaTest = 0.5; f.color.set(0x3a2f28); f.side = THREE.DoubleSide; } this.heads.push([s, f]); s.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); return; }
      s.receiveShadow = true; const mat = s.material as THREE.MeshStandardMaterial; mat.onBeforeCompile = (sh) => { traced(sh); sh.uniforms.uWhole = this.whole; // the hood behind your neck would fill the view when you look down, so it only shows in your shadow
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTall = position.y;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTall; uniform float uWhole;').replace('#include <clipping_planes_fragment>', 'if (vTall > 1.455 && uWhole < 0.5) discard;\n#include <clipping_planes_fragment>'); }; mat.side = THREE.DoubleSide; mat.metalness = 0; mat.roughness = 0.82; if (mat.map) mat.map.anisotropy = 8; if (mat.normalMap) mat.normalMap.anisotropy = 8; });
    this.group.add(model); this.group.scale.setScalar(SIZE);
  }
  /** Where something worn on the left forearm hangs: the wrist at the origin, the back of the arm up, the elbow along +Z. */
  wear(o: THREE.Object3D) { const g = new THREE.Group(); g.position.set(0.2709, 0, 0); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0))); g.add(o); this.bones.LForearm.add(g); }
  /** Turns a bone, and moves it if `p` is given, in the world. */
  private set(n: string, q: THREE.Quaternion, p?: THREE.Vector3) { const b = this.bones[n], up = b.parent!; if (p) b.position.copy(p).applyMatrix4(up.matrixWorld.clone().invert()); b.quaternion.copy(up.getWorldQuaternion(Q()).invert().multiply(q)); b.updateMatrix(); b.matrixWorld.multiplyMatrices(up.matrixWorld, b.matrix); }
  private where(n: string) { return V().setFromMatrixPosition(this.bones[n].matrixWorld); }
  shoulder(s: 1 | -1) { return this.where(s < 0 ? 'LUpperArm' : 'RUpperArm'); }
  /** @param eye the camera @param yaw the way you look, 0 is north @param ground height of the floor @param sit height of a seat, or 0 */
  update(dt: number, eye: THREE.Vector3, yaw: number, pitch: number, ground: number, sit = 0) {
    if (!this.placed || eye.distanceTo(this.last) > 1.2) { this.placed = true; this.yaw = yaw; this.last.copy(eye); this.speed.set(0, 0, 0); for (const f of this.feet) { f.t = 1; f.yaw = f.y1 = yaw; f.p.copy(this.spot(eye, f.s, yaw)); } }
    this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-dt * 9)); const v = eye.clone().sub(this.last).setY(0).divideScalar(Math.max(dt, 1e-3)); this.last.copy(eye); this.speed.lerp(v, 1 - Math.exp(-dt * 12));
    const q = Q().setFromAxisAngle(Y, this.yaw), turn = Q().setFromAxisAngle(Y, this.yaw + Math.PI), back = V(0, 0, 1).applyQuaternion(q), side = V(1).applyQuaternion(q), down = Math.max(0, -pitch), high = eye.y - ground;
    // the spine: hips far enough back for your height, a straight lean, and a little more bend higher up
    const neck = eye.clone().addScaledVector(back, 0.1 + 0.15 * Math.min(1, down * 1.5)).add(V(0, -0.16 - 0.05 * Math.min(1, down * 1.5), 0)).add(this.lean), hipY = ground + (sit ? sit + 0.1 : THREE.MathUtils.clamp(high - 0.745, 0.34, m(0.895) - 0.008)), dy = THREE.MathUtils.clamp((neck.y - hipY) / CHAIN, 0.15, 0.999), tilt = Math.min(1.1, Math.acos(dy)) + 0.05 * down;
    this.group.position.set(0, 0, 0); this.group.quaternion.copy(turn); for (const n in this.bones) { this.bones[n].quaternion.copy(this.own[n]); this.bones[n].position.copy(this.at[n]); } this.group.updateMatrixWorld(true);
    const bow = (n: string, a: number) => this.set(n, Q().setFromAxisAngle(side, -a).multiply(turn).multiply(this.rest[n])); bow('Pelvis', tilt * 0.7 - 0.02); bow('Spine', tilt * 0.85); bow('Spine1', tilt); bow('Spine2', tilt * 1.15); bow('Neck', tilt * 1.2 + 0.1); bow('Head', tilt * 0.5 + down * 0.6); for (const n of ['LClavicle', 'RClavicle']) { this.bones[n].updateMatrixWorld(true); }
    this.group.position.copy(neck).sub(this.where('Neck')); this.group.updateMatrixWorld(true);
    // feet: one at a time, each steps to where it will be needed when it lands
    const sp = this.speed.length(), len = THREE.MathUtils.clamp(0.3 - sp * 0.03, 0.17, 0.3), base = sit ? eye.clone().addScaledVector(back, -0.42) : eye; for (const f of this.feet) { const o = this.feet[f.s < 0 ? 1 : 0], to = this.spot(base, f.s, this.yaw).addScaledVector(this.speed, len * 0.95), off = f.p.distanceTo(to); f.p.y = ground; f.to.y = to.y = ground;
      if (f.t >= 1 && o.t > (sp > 0.6 ? 0.92 : 0.999) && (off > (sp > 0.3 ? 0.14 + sp * 0.07 : 0.13) || Math.abs(wrap(this.yaw - f.yaw)) > 0.5) && off >= o.p.distanceTo(this.spot(base, o.s, this.yaw).addScaledVector(this.speed, len * 0.95)) - 0.05) { f.from.copy(f.p); f.y0 = f.yaw; f.t = 0; } if (f.t < 1) { f.to.copy(to); f.y1 = f.y0 + wrap(this.yaw - f.y0); f.t = Math.min(1, f.t + dt / len); const e = f.t * f.t * (3 - 2 * f.t); f.p.lerpVectors(f.from, f.to, e); f.yaw = f.y0 + (f.y1 - f.y0) * e; } }
    for (const f of this.feet) { const S = f.s < 0 ? 'L' : 'R', lift = f.t < 1 ? Math.sin(f.t * Math.PI) : 0, H = this.where(S + 'Thigh'), roll = f.t < 1 ? Math.sin(f.t * Math.PI * 2) * 0.35 * Math.min(1, sp) : 0, squat = !sit && high < 1.25 ? 1 : 0, heel = roll + squat * 0.35, fy = f.yaw - f.s * 0.13, fq = Q().setFromAxisAngle(Y, fy + Math.PI), fwd = V(0, 0, -1).applyAxisAngle(Y, fy), across = V(1).applyAxisAngle(Y, fy);
      const A = f.p.clone().add(V(0, ANKLE + lift * 0.075 + Math.max(0, heel) * 0.1, 0)).addScaledVector(fwd, Math.max(0, heel) * 0.03), pole = fwd.clone().addScaledVector(side, f.s * (0.12 + squat * 0.3)).add(V(0, 0.15, 0)), K = bendAt(H, A, THIGH, SHIN, pole), limb = (n: string, a: THREE.Vector3, b: THREE.Vector3, p?: THREE.Vector3) => { const u = this.ahead[n], r = facing(X, u); this.set(n, facing(b.clone().sub(a), pole).multiply(r.invert()), p); };
      limb(S + 'Thigh', H, K); limb(S + 'Calf', K, A, K); this.set(S + 'Foot', Q().setFromAxisAngle(across, -heel).multiply(fq).multiply(this.rest[S + 'Foot']), A); this.set(S + 'Toe0', Q().setFromAxisAngle(across, -Math.min(0, heel)).multiply(fq).multiply(this.rest[S + 'Toe0'])); }
  }
  /** Puts an arm where its hand is. Everything is in the world. The turn of the wrist is spread up the forearm, as it is in a real arm. */
  arm(r: Reach) {
    const S = r.side < 0 ? 'L' : 'R', a = this.shoulder(r.side), hq = r.quat.clone().multiply(HAND), f = r.hand.clone().sub(r.elbow), up = facing(r.elbow.clone().sub(a), r.pole), z = Z.clone().applyQuaternion(up), fq = facing(f, z.clone().cross(f)), rel = fq.clone().invert().multiply(hq);
    const t = 2 * Math.atan2(rel.x, rel.w) - r.side * 91 * DEG, now = this.twist[S] + wrap(t - this.twist[S]); this.twist[S] = Math.abs(now) > 3.6 ? wrap(now) : now; const w = this.twist[S];
    this.set(S + 'UpperArm', up.multiply(Q().setFromAxisAngle(X, w * 0.12))); this.set(S + 'Forearm', fq.multiply(Q().setFromAxisAngle(X, w * r.share)), r.elbow); this.set(S + 'Hand', hq, r.hand); this.fingers(S, r.side, r.fingers);
  }
  private fingers(S: string, s: number, n: number[]) {
    const q = Q(), hand = this.bones[S + 'Hand'], curl = (b: string, a: number) => { const o = this.own[b]; this.bones[b].quaternion.copy(o).multiply(q.setFromAxisAngle(Z, (a - 2 * Math.atan2(o.z, o.w) / DEG) * DEG)); };
    for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) { const b = `${S}Finger${f + 1}${j || ''}`; curl(b, n[f * 3 + j]); if (!j) this.bones[b].quaternion.premultiply(q.setFromAxisAngle(Y, -s * n[12 + f] * DEG)); }
    const t = this.bones[`${S}Finger0`]; t.quaternion.copy(this.own[`${S}Finger0`]).premultiply(q.setFromAxisAngle(Y, -s * n[16] * DEG)).premultiply(q.setFromAxisAngle(X, -s * n[17] * DEG)); curl(`${S}Finger01`, n[18]); curl(`${S}Finger02`, n[19]); hand.updateMatrixWorld(true);
  }
  private spot(eye: THREE.Vector3, s: number, yaw: number) { return V(s * 0.1, 0, 0.1).applyAxisAngle(Y, yaw).add(eye).setY(0); }
}
