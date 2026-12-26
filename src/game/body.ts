import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEG, rng } from '../core/noise';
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
const UPPER = m(0.2858), FORE = m(0.2709), THIGH = m(0.399), SHIN = m(0.3967), ANKLE = m(0.102);
/** From the bones of a hand to the frame its poses are written in: fingers along -Z, palm facing -Y. The same for both hands. */
const HAND = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, -1, 0), V(-1, 0, 0))), HAND1 = HAND.clone().invert(), PALM = V(0, -0.025, -0.095);
/** How a hand is held: how far each finger joint is bent (index to little), how far the fingers spread, and four turns of the thumb. All in degrees. */
export interface Fingers { curl: [number, number, number][]; splay: number[]; thumb: [number, number, number, number] }
/** Where a hand should be, in the world. `task` is 0 to let the recorded movement have the arm and 1 to put the hand exactly here. */
export interface Reach { side: 1 | -1; hand: THREE.Vector3; quat: THREE.Quaternion; task: number; fingers: number[]; wrist: number; /** 1 lifts the elbow out to the side, as when you look at a watch */ out: number }
interface Clip { from: number; frames: number; speed: number }
interface Moves { fps: number; bones: string[]; clips: Record<'idle' | 'walk' | 'run' | 'crouch' | 'sit', Clip>; data: Int16Array }
type Which = keyof Moves['clips'];
const turnY = (a: number) => Q().setFromAxisAngle(Y, a), ease = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** One copy of the model with its bones. */
class Figure {
  group = new THREE.Group(); bones: Record<string, THREE.Bone> = {}; rest: Record<string, THREE.Quaternion> = {}; own: Record<string, THREE.Quaternion> = {}; at: Record<string, THREE.Vector3> = {}; ahead: Record<string, THREE.Vector3> = {}; meshes: THREE.Mesh[] = []; twist = { L: 0, R: 0 };
  constructor(model: THREE.Object3D) {
    model.updateMatrixWorld(true); model.traverse((o) => { const b = o as THREE.Bone; if (b.isBone) { const n = b.name.replace(/^Bip01[ _]/, '').replace(/[ _]/g, ''); this.bones[n] = b; this.own[n] = b.quaternion.clone(); this.at[n] = b.position.clone(); this.rest[n] = b.getWorldQuaternion(Q()); this.ahead[n] = Z.clone().applyQuaternion(this.rest[n].clone().invert()); } const s = o as THREE.Mesh; if (s.isMesh) { s.frustumCulled = false; this.meshes.push(s); } });
    this.group.add(model); this.group.scale.setScalar(SIZE);
  }
  /** Turns a bone, and moves it if `p` is given, in the world. */
  set(n: string, q: THREE.Quaternion, p?: THREE.Vector3) { const b = this.bones[n], up = b.parent!; if (p) b.position.copy(p).applyMatrix4(up.matrixWorld.clone().invert()); b.quaternion.copy(up.getWorldQuaternion(Q()).invert().multiply(q)); b.updateMatrix(); b.matrixWorld.multiplyMatrices(up.matrixWorld, b.matrix); }
  where(n: string) { return V().setFromMatrixPosition(this.bones[n].matrixWorld); }
  facing(n: string) { return this.bones[n].getWorldQuaternion(Q()); }
  reset() { this.group.position.set(0, 0, 0); this.group.quaternion.identity(); for (const n in this.bones) { this.bones[n].quaternion.copy(this.own[n]); this.bones[n].position.copy(this.at[n]); } this.group.updateMatrixWorld(true); }
  copy(f: Figure) { this.group.position.copy(f.group.position); for (const n in this.bones) { this.bones[n].quaternion.copy(f.bones[n].quaternion); this.bones[n].position.copy(f.bones[n].position); } this.group.updateMatrixWorld(true); }

  /** Where the recorded movement has this hand, in the frame that hand poses are written in. */
  hang(side: 1 | -1) { const n = side < 0 ? 'LHand' : 'RHand'; return { p: this.where(n), q: this.facing(n).multiply(HAND1) }; }
  /** Pull the jacket in under both cuffs in bind space. Keep the palms and fingers intact. */
  tuck() {
    for (const m of this.meshes) {
      if (m.name.startsWith('head')) continue;
      const s = m as THREE.SkinnedMesh, p = s.geometry.attributes.position, v = V(), back = s.bindMatrix.clone().invert();
      const at = (n: string) => V().setFromMatrixPosition(s.skeleton.boneInverses[s.skeleton.bones.indexOf(this.bones[n])].clone().invert());
      const skin = new THREE.BufferAttribute(new Float32Array(p.count), 1);
      for (const side of ['L', 'R']) {
        const tip = s.skeleton.bones.indexOf(this.bones[side + 'ForeTwist1']);
        const h = at(side + 'Hand'), ax = at(side + 'Forearm').sub(h).normalize();
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(s.bindMatrix).sub(h);
          const t = v.dot(ax);
          if (t > 0.23 || t < -0.22) continue;
          const c = ax.clone().multiplyScalar(t), o = v.clone().sub(c), r = o.length();
          if (r > 0.11) continue;
          if (t > 0.067) {
            // Taper the sleeve from the elbow into the knitted band without erasing the folds.
            const weight = ease((t - 0.067) / 0.035) * (1 - ease((t - 0.15) / 0.08));
            o.multiplyScalar(1 - weight * 0.13);
            v.copy(c).add(o).add(h).applyMatrix4(back);
            p.setXYZ(i, v.x, v.y, v.z);
            continue;
          }
          // The hand and jacket occupy separate UV islands in the Rocketbox atlas.
          if (t < -0.04 || s.geometry.attributes.uv.getY(i) > 0.83) { skin.setX(i, 1); continue; }
          if (t < 0.055) {
            s.geometry.attributes.skinIndex.setXYZW(i, tip, 0, 0, 0);
            s.geometry.attributes.skinWeight.setXYZW(i, 1, 0, 0, 0);
          }
          const limit = 0.028 + Math.max(0, t - 0.038) * 0.41;
          if (r <= limit || t < -0.039) continue;
          const shrink = 1 - ease((t - 0.055) / 0.012);
          v.copy(c).addScaledVector(ax, Math.max(0, -0.01 - t)).addScaledVector(o, 1 - shrink * (1 - limit / r)).add(h).applyMatrix4(back);
          p.setXYZ(i, v.x, v.y, v.z);
        }
      }
      s.geometry.setAttribute('skinArea', skin);
    }
  }
  /** Puts an arm where its hand should be. Returns how far the hand is out of reach. */
  arm(r: Reach, yaw: number) {
    const S = r.side < 0 ? 'L' : 'R', now = this.hang(r.side), k = r.task, P = now.p.clone().lerp(r.hand, k), Q1 = now.q.clone().slerp(r.quat, k); let a = this.where(S + 'UpperArm'); const e0 = this.where(S + 'Forearm'), mid = e0.clone().sub(a.clone().lerp(now.p, 0.5)), pole = V(r.side * 0.42, -1, 0.42).lerp(V(r.side, -0.1 + 0.42 * ease((r.out - 0.7) / 0.3), -0.75), r.out).applyAxisAngle(Y, yaw);
    if (k > 0.001) { // the shoulder goes with the arm a little
      const u = now.p.clone().sub(a).normalize(), w = P.clone().sub(a).normalize(), lift = Q().slerp(Q().setFromUnitVectors(u, w), (0.16 + 0.19 * ease((P.distanceTo(a) - 0.51) / 0.25)) * k); this.set(S + 'Clavicle', lift.multiply(this.facing(S + 'Clavicle'))); this.bones[S + 'Clavicle'].updateMatrixWorld(true); a = this.where(S + 'UpperArm'); }
    if (mid.lengthSq() > 1e-6) pole.lerp(mid.normalize(), 1 - k);
    // Past normal reach, preserve a bent elbow and put most of the extra reach at the shoulder.
    const bend = () => {
      const distance = P.distanceTo(a), long = ease((distance - 0.52) / 0.25);
      const extra = Math.max(0, distance * (1 + (0.045 + 0.082 * long) * k) - UPPER - FORE);
      return bendAt(a, P, UPPER + extra * 0.73, FORE + extra * 0.27, pole);
    };
    let el = bend();
    // a wrist only bends so far. Past that the whole hand turns about its palm, so what it holds stays in it
    for (let n = 0; n < 3; n++) { const b = Z.clone().applyQuaternion(Q1), d = el.clone().sub(P).normalize(), x = b.angleTo(d), lim = r.wrist + (1 - k) * 0.5; if (x <= lim) break; const grip = PALM.clone().applyQuaternion(Q1).add(P); Q1.premultiply(Q().slerp(Q().setFromUnitVectors(b, d), (x - lim) / x)); P.copy(grip).sub(PALM.clone().applyQuaternion(Q1)); el = bend(); }
    const over = Math.max(0, P.distanceTo(a) - UPPER - FORE), hq = Q1.multiply(HAND), up = facing(el.clone().sub(a), pole), z = Z.clone().applyQuaternion(up), f = P.clone().sub(el), fq = facing(f, z.clone().cross(f)), rel = fq.clone().invert().multiply(hq);
    const t = 2 * Math.atan2(rel.x, rel.w) - r.side * 91 * DEG, next = this.twist[S] + wrap(t - this.twist[S]); this.twist[S] = Math.abs(next) > 3.6 ? wrap(next) : next; const w = this.twist[S];
    const curls = Object.keys(this.bones).filter((n) => n.startsWith(S + 'Finger')).map((n) => [n, this.bones[n].quaternion.clone()] as const);
    this.set(S + 'UpperArm', up); { const l = this.own[S + 'UpperArm'].clone().invert().multiply(this.bones[S + 'UpperArm'].quaternion), roll = wrap(2 * Math.atan2(l.x, l.w)); this.bones[S + 'UpTwist'].quaternion.setFromAxisAngle(X, -roll * 0.75).multiply(this.own[S + 'UpTwist']); }
    // Twist bones have their own bind axes. Rotate about the parent's X before applying that rest rotation.
    // Keep both twist pivots on the elbow-to-wrist segment even during a long reach.
    this.set(S + 'Forearm', fq.multiply(Q().setFromAxisAngle(X, w * 0.3)), el); this.bones[S + 'ForeTwist'].position.set(f.length() * 0.5 / SIZE, 0, 0);
    this.bones[S + 'ForeTwist1'].position.set(f.length() / SIZE, 0, 0);
    this.bones[S + 'ForeTwist'].quaternion.setFromAxisAngle(X, w * 0.33).multiply(this.own[S + 'ForeTwist']); this.bones[S + 'ForeTwist1'].quaternion.setFromAxisAngle(X, w * 0.65).multiply(this.own[S + 'ForeTwist1']); this.set(S + 'Hand', hq, P);
    this.fingers(S, r.side, r.fingers); if (k < 1) for (const [n, q] of curls) this.bones[n].quaternion.slerp(q, 1 - k); this.bones[S + 'UpperArm'].updateMatrixWorld(true); return over;
  }
  private fingers(S: string, s: number, n: number[]) {
    const q = Q(), curl = (b: string, a: number) => { const o = this.own[b]; this.bones[b].quaternion.copy(o).multiply(q.setFromAxisAngle(Z, (a - 2 * Math.atan2(o.z, o.w) / DEG) * DEG)); };
    for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) { const b = `${S}Finger${f + 1}${j || ''}`; curl(b, n[f * 3 + j]); if (!j) this.bones[b].quaternion.premultiply(q.setFromAxisAngle(Y, -s * n[12 + f] * DEG)); }
    const t = this.bones[`${S}Finger0`]; t.quaternion.copy(this.own[`${S}Finger0`]).premultiply(q.setFromAxisAngle(Y, -s * n[16] * DEG)).premultiply(q.setFromAxisAngle(X, -s * n[17] * DEG)); curl(`${S}Finger01`, n[18]); curl(`${S}Finger02`, n[19]);
  }
}

/**
 * Your own body: a real model moved by recorded people. There are two copies. `own` is what you see when you look down or raise a hand.
 * `outer` casts your shadow and shows in mirrors, and its arms hang and swing as recorded, because hands held up in your view would look
 * wrong from outside. Both do the same thing whenever a hand touches something. The files come from tools/build-body.py and build-moves.py.
 */
export class Body {
  group = new THREE.Group(); lean = V(); own: Figure; outer: Figure; private skins: [THREE.Mesh, THREE.Material, THREE.Material][] = [];
  private feet = [-1, 1].map((s) => ({ s, p: V(), from: V(), to: V(), yaw: 0, y0: 0, y1: 0, t: 1 })); private yaw = 0; private placed = false; private last = V(); private speed = V(); private phase = 0; private clock = 0; private hips = 0; private back = false; private w: Record<Which, number> = { idle: 1, walk: 0, run: 0, crouch: 0, sit: 0 };
  static async load(base: string) {
    const load = () => new GLTFLoader().loadAsync(base + 'body.glb'), [a, b, info, bin] = await Promise.all([load(), load(), fetch(base + 'moves.json').then((r) => r.json()), fetch(base + 'moves.bin').then((r) => r.arrayBuffer())]); return new Body(a.scene, b.scene, { ...info, data: new Int16Array(bin) });
  }
  constructor(own: THREE.Object3D, outer: THREE.Object3D, private moves: Moves) {
    this.own = new Figure(own); this.outer = new Figure(outer); this.group.add(this.own.group, this.outer.group); const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const grain = fabricDetail();
    const cloth = (m: THREE.MeshStandardMaterial, hood: boolean) => {
      m.side = THREE.DoubleSide; m.metalness = 0; m.roughness = 0.89;
      for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 8;
      m.normalScale.setScalar(0.91);
      m.onBeforeCompile = (sh) => {
        traced(sh);
        sh.uniforms.grain = { value: grain };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute float skinArea;
          varying vec2 vBody;`).replace('#include <begin_vertex>', `#include <begin_vertex>
          vBody = vec2(position.y, skinArea);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform sampler2D grain;
          varying vec2 vBody;`).replace('#include <map_fragment>', `#include <map_fragment>
          vec3 weave = texture2D(grain, vMapUv * 18.0).rgb - 0.5;
          diffuseColor.rgb *= mix(vec3(0.94), vec3(0.92, 0.81, 0.8), vBody.y) * (1.0 + weave.z * mix(0.24, 0.12, vBody.y));`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal + tbn * vec3(weave.xy * mix(0.14, 0.09, vBody.y), 0.0));`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor -= 0.2 * vBody.y;`);
        if (hood) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `if (vBody.x > 1.455) discard;
          #include <clipping_planes_fragment>`);
      };
      m.customProgramCacheKey = () => 'cloth' + hood;
    };
    for (const f of [this.own, this.outer]) f.tuck();
    for (const s of this.own.meshes) { s.castShadow = false; s.receiveShadow = true; if (s.name.startsWith('head')) s.visible = false; else cloth(s.material as THREE.MeshStandardMaterial, true); }
    for (const s of this.outer.meshes) { s.castShadow = true; const f = s.material as THREE.MeshStandardMaterial; if (s.name.startsWith('head')) { f.metalness = 0; if (f.name.startsWith('hair')) { f.transparent = false; f.alphaTest = 0.5; f.color.set(0x3a2f28); f.side = THREE.DoubleSide; } } else cloth(f, false); this.skins.push([s, f, none]); s.material = none; }
    const cuff = knitCuff();
    for (const f of [this.own, this.outer]) for (const side of ['L', 'R']) {
      const band: THREE.Mesh = cuff.clone();
      f.bones[side + 'ForeTwist1'].add(band);
      band.quaternion.copy(f.own[side + 'ForeTwist1']).invert();
      band.receiveShadow = true;
      if (f === this.outer) { band.castShadow = true; this.skins.push([band, cuff.material, none]); band.material = none; }
    }
  }
  /** Swaps to the outer copy for a mirror, and back for your own eyes. */
  private reflectedWatch?: THREE.Group;
  seen(on: boolean) { this.own.group.visible = !on; if (this.reflectedWatch) this.reflectedWatch.visible = on; for (const [m, face, no] of this.skins) m.material = on ? face : no; }
  /** Where something worn on the left forearm hangs: the wrist at the origin, the back of the arm up, the elbow along +Z. */
  wear(make: () => THREE.Object3D) {
    for (const f of [this.own, this.outer]) {
      const g = new THREE.Group();
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)));
      g.quaternion.premultiply(f.own.LForeTwist1.clone().invert());
      g.add(make());
      f.bones.LForeTwist1.add(g);
      if (f === this.outer) { this.reflectedWatch = g; g.visible = false; }
    }
  }

  /** Reads one moment of a recording: how far bone `b` has turned from rest, and for b = -1 where the hips are. */
  private read(c: Clip, t: number, b: number, out: THREE.Quaternion) { const N = this.moves.bones.length, row = 3 + N * 4, f = ((t % c.frames) + c.frames) % c.frames, i = Math.floor(f), k = f - i, D = this.moves.data, at = (j: number) => (c.from + (j % c.frames)) * row + 3 + b * 4, q = (o: number) => Q().set(D[o] / 32767, D[o + 1] / 32767, D[o + 2] / 32767, D[o + 3] / 32767); return out.copy(q(at(i))).slerp(q(at(i + 1)), k).normalize(); }
  private hip(c: Clip, t: number) { const row = 3 + this.moves.bones.length * 4, f = ((t % c.frames) + c.frames) % c.frames, i = Math.floor(f), k = f - i, D = this.moves.data, p = (j: number) => { const o = (c.from + (j % c.frames)) * row; return V(D[o], D[o + 1], D[o + 2]).divideScalar(10000); }; return p(i).lerp(p(i + 1), k); }

  /** @param eye the camera @param yaw the way you look, 0 is north @param ground height of the floor @param sit height of a seat, or 0 */
  update(dt: number, eye: THREE.Vector3, yaw: number, pitch: number, ground: number, sit = 0) {
    const F = this.outer, C = this.moves.clips, fps = this.moves.fps;
    if (!this.placed || eye.distanceTo(this.last) > 1.2) { this.placed = true; this.yaw = yaw; this.last.copy(eye); this.speed.set(0, 0, 0); for (const f of this.feet) { f.t = 1; f.yaw = f.y1 = yaw; f.p.copy(this.spot(eye, f.s, yaw)); } }
    this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-dt * 9)); const v = eye.clone().sub(this.last).setY(0).divideScalar(Math.max(dt, 1e-3)); this.last.copy(eye); this.speed.lerp(v, 1 - Math.exp(-dt * 10)); const sp = sit ? 0 : this.speed.length(), high = eye.y - ground, down = Math.max(0, -pitch), low = sit ? 0 : ease((1.4 - high) / 0.35);
    // how much of each recording to use
    const go = ease((sp - 0.12) / 0.7), run = ease((sp - 2.3) / 1.1) * (1 - low), W = this.w, want: Record<Which, number> = { sit: sit ? 1 : 0, crouch: sit ? 0 : low * (1 - go), idle: sit ? 0 : (1 - low) * (1 - go), walk: go * (1 - run), run: go * run }; const e = 1 - Math.exp(-dt * 11); for (const k in W) W[k as Which] += (want[k as Which] - W[k as Which]) * e;
    // which way the legs go. Walking backwards is walking played in reverse
    if (sp > 0.25) { let a = wrap(Math.atan2(-this.speed.x, -this.speed.z) - this.yaw); if (Math.abs(a) > (this.back ? 1.45 : 1.75)) { this.back = true; a = wrap(a + Math.PI); } else this.back = false; this.hips += (THREE.MathUtils.clamp(a, -1.2, 1.2) - this.hips) * e; } else this.hips *= 1 - e;
    const stride = (c: Clip) => c.speed * SIZE * c.frames / fps, len = (stride(C.walk) + (stride(C.run) - stride(C.walk)) * run) * (1 + 0.18 * ease((sp - 1.3) / 0.9) * (1 - run)); this.phase = (this.phase + (this.back ? -1 : 1) * sp * dt / len + 1) % 1; this.clock += dt * fps; const when = (k: Which) => k === 'walk' || k === 'run' ? this.phase * C[k].frames : this.clock, on = (Object.keys(W) as Which[]).filter((k) => W[k] > 0.004);
    // the whole body as recorded, facing the way you face
    F.reset(); const base = V(eye.x, ground, eye.z).add(V(0, 0, 0.1).applyAxisAngle(Y, this.yaw)), side = V(1).applyAxisAngle(Y, this.yaw), hip = V(), share: Record<string, number> = { Pelvis: 1, Spine: 0.72, Spine1: 0.42, Spine2: 0.16 }, bow: Record<string, number> = { Pelvis: 0.35, Spine: 0.55, Spine1: 0.8, Spine2: 1, Neck: 1, Head: 1 }, tilt = 0.32 * down * (sit ? 0.4 : 1) + low * go * 0.5, d = Q(); let sum = 0; for (const k of on) { hip.addScaledVector(this.hip(C[k], when(k)), W[k]); sum += W[k]; } hip.divideScalar(sum || 1); const pelvis = base.clone().add(hip.clone().multiplyScalar(SIZE).applyAxisAngle(Y, this.yaw + Math.PI + this.hips));
    this.moves.bones.forEach((n, i) => { let q: THREE.Quaternion | null = null, a = 0; for (const k of on) { this.read(C[k], when(k), i, d); a += W[k]; if (!q) q = d.clone(); else q.slerp(d, W[k] / a); } const leg = /Thigh|Calf|Foot|Toe/.test(n), arm = /Clavicle|Arm|arm|Hand|Finger/.test(n), r = turnY(this.yaw + Math.PI + this.hips * (leg ? 1 : share[n] ?? 0)).multiply(q!); if (n === 'Head') r.copy(turnY(this.yaw + Math.PI)).premultiply(Q().setFromAxisAngle(side, Math.max(-0.8, pitch * 0.62))); else if (!leg) r.premultiply(Q().setFromAxisAngle(side, -tilt * (arm ? 0.6 : bow[n] ?? 1))); F.set(n, r.multiply(F.rest[n]), i ? undefined : pelvis); });
    const soles = (['L', 'R'] as const).map((S) => ({ p: F.where(S + 'Foot'), q: F.facing(S + 'Foot'), toe: F.facing(S + 'Toe0'), knee: F.where(S + 'Calf') }));
    // then slide it under your eyes, and let the legs make up the difference
    const neck = eye.clone().add(V(0, 0, 0.1 + 0.15 * Math.min(1, down * 1.5)).applyAxisAngle(Y, this.yaw)).add(V(0, -0.16 - 0.05 * Math.min(1, down * 1.5), 0)).add(this.lean), shift = neck.sub(F.where('Neck')); if (!sit) { const top = ground + m(0.905) - pelvis.y; shift.y = Math.min(shift.y, top); } F.group.position.copy(shift); F.group.updateMatrixWorld(true);
    // standing still, each foot stays where it is until it has to step
    const stepLen = 0.3; for (const f of this.feet) { const o = this.feet[f.s < 0 ? 1 : 0], to = this.spot(eye, f.s, this.yaw), off = f.p.distanceTo(to); f.p.y = f.to.y = to.y = ground; if (go > 0.5) { const c = soles[f.s < 0 ? 0 : 1].p; f.p.set(c.x, ground, c.z); f.yaw = f.y1 = this.yaw + this.hips; f.t = 1; continue; }
      if (f.t >= 1 && o.t > 0.999 && (off > 0.13 || Math.abs(wrap(this.yaw - f.yaw)) > 0.5) && off >= o.p.distanceTo(this.spot(eye, o.s, this.yaw)) - 0.05) { f.from.copy(f.p); f.y0 = f.yaw; f.t = 0; } if (f.t < 1) { f.to.copy(to); f.y1 = f.y0 + wrap(this.yaw - f.y0); f.t = Math.min(1, f.t + dt / stepLen); const k = ease(f.t); f.p.lerpVectors(f.from, f.to, k); f.yaw = f.y0 + (f.y1 - f.y0) * k; } }
    const still = W.idle * (1 - go); for (const [i, f] of this.feet.entries()) { const S = f.s < 0 ? 'L' : 'R', c = soles[i], lift = f.t < 1 ? Math.sin(f.t * Math.PI) : 0, H = F.where(S + 'Thigh'), fy = f.yaw - f.s * 0.13, A = c.p.clone().add(sit ? V(shift.x, 0, shift.z) : V()).lerp(f.p.clone().add(V(0, ANKLE + lift * 0.06, 0)), still), q = c.q.clone().slerp(turnY(fy + Math.PI).multiply(F.rest[S + 'Foot']), still), toe = c.toe.clone().slerp(turnY(fy + Math.PI).multiply(F.rest[S + 'Toe0']), still);
      const pole = c.knee.clone().sub(soles[i].p).normalize().multiplyScalar(0.25).add(V(f.s * 0.1, 0.1, -1).applyAxisAngle(Y, this.yaw + this.hips)), K = bendAt(H, A, THIGH, SHIN, pole), limb = (n: string, a: THREE.Vector3, b: THREE.Vector3, p?: THREE.Vector3) => F.set(n, facing(b.clone().sub(a), pole).multiply(facing(X, F.ahead[n]).invert()), p); limb(S + 'Thigh', H, K); limb(S + 'Calf', K, A, K); F.set(S + 'Foot', q, A); F.set(S + 'Toe0', toe); }
    F.group.updateMatrixWorld(true); this.own.copy(F);
  }
  /** Puts an arm where its hand should be in both copies. Your own view and the outside may give the hand a different share of the work. */
  arm(r: Reach, outside: number) { this.outer.arm({ ...r, task: outside }, this.yaw); return this.own.arm(r, this.yaw); }
  private spot(eye: THREE.Vector3, s: number, yaw: number) { return V(s * 0.1, 0, 0.1).applyAxisAngle(Y, yaw).add(eye).setY(0); }
}

// A rolled edge, rib knit and two raised seams. Local X runs from elbow to hand.
function knitCuff() {
  const profile = [[-66, 28], [-60, 38], [-55, 40], [-51, 40], [-48, 37], [-47, 34], [-44, 35], [-42, 35], [-40, 33], [-36, 32],
    [-15, 32], [-11, 33], [12, 34], [15, 35], [18, 35], [20, 33], [20, 25], [15, 16], [6, 10], [0, 0]];
  const points: number[] = [], rgb: number[] = [], faces: number[] = [], n = 240;
  const yarn = new THREE.Color(0x36312c);
  profile.forEach(([x, r], i) => {
    for (let j = 0; j < n; j++) {
      const a = j * Math.PI * 2 / n, rib = i >= 8 && i <= 12 ? Math.cos(60 * a) : 0;
      const radius = (r + 0.32 * rib) / 1000, shade = (i === 5 || i >= 16 ? 0.42 : i === 6 || i === 14 ? 1.35 : 1) + 0.18 * rib;
      points.push(x / 1000, Math.cos(a) * radius, Math.sin(a) * radius);
      rgb.push(yarn.r * shade, yarn.g * shade, yarn.b * shade);
      if (i) { const a = i * n + j, b = i * n + (j + 1) % n; faces.push(a - n, b - n, a, b - n, b, a); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(faces); geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }));
}

// Mipmapped fibre and pore detail follows the original UVs, including across bent fingers.
function fabricDetail() {
  const size = 128, data = new Uint8Array(size * size * 4), random = rng(4829);
  for (let i = 0; i < size * size; i++) {
    const x = i % size, y = Math.floor(i / size);
    data[4 * i] = random() * 255;
    data[4 * i + 1] = random() * 255;
    data[4 * i + 2] = random() * 180 + ((x + y) % 4 < 2 ? 75 : 0);
    data[4 * i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}
