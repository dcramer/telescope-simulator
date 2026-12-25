import * as THREE from 'three';
import { DEG } from '../core/noise';
import { Kit, puck, turned } from '../core/kit';
import { mats } from '../gear/materials';
import { SITE } from '../sky/ephem';
import type { Body, Fingers } from './body';

export type Pose = 'grip' | 'pinch' | 'flat' | 'point' | 'loose' | 'clamp' | 'knob' | 'barrel' | 'wide' | 'fist' | 'read' | 'support';
const POSES: Record<Pose, Fingers> = {
  grip: { curl: [[48, 52, 30], [54, 56, 32], [58, 58, 34], [62, 56, 34]], splay: [2, 0, -3, -7], thumb: [-14, 52, 24, 26] },
  pinch: { curl: [[42, 46, 16], [48, 50, 22], [58, 58, 30], [64, 60, 32]], splay: [1, 0, -3, -6], thumb: [-20, 46, 14, 18] },
  knob: { curl: [[36, 48, 26], [40, 52, 28], [46, 54, 30], [52, 54, 30]], splay: [3, 0, -3, -6], thumb: [-16, 50, 10, 24] },
  flat: { curl: [[10, 14, 8], [8, 13, 8], [10, 15, 9], [14, 17, 10]], splay: [0, 0, 0, 0], thumb: [-8, 6, 4, 10] },
  clamp: { curl: [[30, 20, 10], [28, 20, 10], [30, 22, 12], [34, 24, 14]], splay: [3, 0, -2, -4], thumb: [-4, 34, 16, 22] },
  loose: { curl: [[6, 11, 6], [9, 13, 7], [12, 17, 10], [16, 21, 12]], splay: [1, 0, -1, -2], thumb: [-6, 9, 4, 11] },
  wide: { curl: [[27, 49, 30], [31, 50, 31], [34, 51, 30], [38, 55, 30]], splay: [2, 0, -3, -6], thumb: [21, 73, 4, 19] },
  fist: { curl: [[58, 81, 44], [65, 84, 48], [71, 84, 48], [76, 79, 46]], splay: [1, -1, -2, -4], thumb: [-12, 29, 12, 21] },
  read: { curl: [[22, 36, 20], [31, 40, 23], [36, 44, 25], [44, 50, 30]], splay: [3, 1, -1, -3], thumb: [-6, 23, 8, 17] },
  barrel: { curl: [[33, 61, 39], [39, 60, 37], [41, 58, 36], [43, 63, 36]], splay: [1, -2, -4, -6], thumb: [14, 74, 6, 14] },
  support: { curl: [[12, 22, 12], [10, 18, 9], [13, 21, 12], [17, 24, 15]], splay: [6, 1, -3, -8], thumb: [10, 16, 18, 22] },
  point: { curl: [[6, 10, 6], [70, 78, 42], [76, 80, 42], [78, 78, 42]], splay: [0, 0, -2, -5], thumb: [-24, 56, 26, 34] },
};
const flatten = (s: Fingers) => [...s.curl.flat(), ...s.splay, ...s.thumb], FLAT = Object.fromEntries(Object.entries(POSES).map(([k, v]) => [k, flatten(v)])) as Record<Pose, number[]>;

/** One hand: its wrist at `pos`, turned by `quat` (fingers along -Z, palm facing -Y), in front of the camera. */
export class Arm {
  pos = new THREE.Vector3(); quat = new THREE.Quaternion(); fingers = [...FLAT.loose]; wrist = 0.95; out = 0; /** 1 when the arm should just hang */ off = 1; /** 1 while the hand is doing something, 0 while it just hangs there */ busy = 0;
  private from = { off: 1, p: new THREE.Vector3(), q: new THREE.Quaternion() }; private t = 1; private arc = 0; private key = 'off'; pose: Pose = 'loose';
  constructor(public side: 1 | -1) { this.rest(this.pos, this.quat); }
  private rest(p: THREE.Vector3, q: THREE.Quaternion) { p.set(this.side * 0.24, -0.62, -0.06); q.setFromEuler(new THREE.Euler(-0.9, this.side * 0.2, -this.side * 1.2, 'YXZ')); }
  /** Bends the fingers. `tight` closes them a little more, or opens them if it is below zero. */
  // Let the fingers meet a nearby part before it starts to lift.
  lifting(id: string) { return this.key === id ? THREE.MathUtils.smoothstep(this.t, 0.68, 1) : 0; }
  private bend(dt: number, tight: number) {
    const to = FLAT[this.pose], open = this.pose === 'loose' || this.pose === 'read' ? 0 : 1 - THREE.MathUtils.smoothstep(this.t, 0.55, 0.98);
    const e = 1 - Math.exp(-dt * (open ? 27 : 19));
    for (let i = 0; i < this.fingers.length; i++) {
      const target = this.pose === 'loose' ? THREE.MathUtils.lerp(to[i], FLAT.fist[i], tight)
        : to[i] + (i < 12 ? tight * (i % 3 === 0 ? 0.6 : 0.8) : i > 15 ? tight * 0.35 : 0);
      this.fingers[i] += (THREE.MathUtils.lerp(target, FLAT.flat[i], open) - this.fingers[i]) * e;
    }
  }
  /** Move towards a place in front of the camera. A new `key` starts a fresh, smooth reach; the same key follows exactly. `wrist` is how far the wrist may bend, in radians. */
  aim(key: string, dt: number, p?: THREE.Vector3, q?: THREE.Quaternion, pose: Pose = 'flat', len = 0.24, tight = 0, wrist = 0.95) {
    const e = 1 - Math.exp(-dt * 12);
    const elbow = key === 'watch' || key === 'compassCheck' ? 1 : key === 'rest' ? 0.57 : key.startsWith('balance') ? 0.69 : 0;
    this.wrist += (wrist - this.wrist) * e;
    this.out += (elbow - this.out) * e;
    this.busy += ((key === 'rest' || key === 'off' ? 0 : 1) - this.busy) * (1 - Math.exp(-dt * 9));
    if (key !== this.key) {
      this.arc = p ? Math.min(0.065, this.pos.distanceTo(p) * 0.17) : 0;
      this.key = key;
      this.from.off = this.off;
      this.from.p.copy(this.pos);
      this.from.q.copy(this.quat);
      this.t = 0;
    }
    this.pose = p ? pose : 'loose';
    const tp = p ?? new THREE.Vector3(), tq = q ?? new THREE.Quaternion();
    if (!p) this.rest(tp, tq);
    this.t = Math.min(1, this.t + dt / len);
    const s = this.t * this.t * (3 - 2 * this.t);
    this.pos.lerpVectors(this.from.p, tp, s);
    this.off = THREE.MathUtils.lerp(this.from.off, key === 'off' ? 1 : 0, s);
    const bow = 4 * s * (1 - s) * this.arc;
    this.pos.x += this.side * bow * 0.65;
    this.pos.y += bow * (key === 'watch' ? -0.5 : 0.45);
    this.pos.z += bow * 0.55;
    if (this.pos.lengthSq() < 0.035) this.pos.setLength(0.187);
    this.quat.slerpQuaternions(this.from.q, tq, s); this.bend(dt, tight);
  }
}
/** What your two hands are doing, and the watch on the left arm. */
export class Arms {
  right = new Arm(1); left = new Arm(-1); private rings: THREE.Object3D[] = []; private face: THREE.CanvasTexture; private ctx: CanvasRenderingContext2D; private shown = '';
  constructor(body: Body) {
    const fore = new THREE.Group();
    // the watch: worn over the cuff, twelve o'clock on the side away from you when you raise your arm
    const M = mats(), k = new Kit(); k.at(0, 0.0335, 0.026, [0, 0, 0], () => { k.add(M.black, puck(0.0215, 0.011, 0.002, 56)); k.add(M.steel, turned([[0.0182, 0.0055], [0.0212, 0.0055], [0.0212, 0.0075], [0.0195, 0.0088], [0.0182, 0.0078]], 56)); for (const z of [-0.012, 0.012]) k.add(M.steel, puck(0.0021, 0.005, 0.0006, 14), -0.0225, 0, z, [0, 0, Math.PI / 2]); });
    k.add(M.rubber, strap()); fore.add(k.build(false)); const c = document.createElement('canvas'); c.width = c.height = 256; this.ctx = c.getContext('2d')!; this.face = new THREE.CanvasTexture(c); this.face.colorSpace = THREE.SRGBColorSpace; this.face.anisotropy = 8;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.0184, 48), new THREE.MeshBasicMaterial({ map: this.face, color: new THREE.Color(0.55, 0.55, 0.55) })); dial.position.set(0, 0.0399, 0.026); dial.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0))); fore.add(dial);
    // a compass ring turns round the time. N is magnetic north, and the star is true north, as on the compass in the shed
    const rc = document.createElement('canvas'); rc.width = rc.height = 512; const x = rc.getContext('2d')!; x.translate(256, 256); x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 72; i++) { x.save(); x.rotate(i * 5 * DEG); x.strokeStyle = i % 6 ? '#7c1a10' : '#d8351f'; x.lineWidth = i % 6 ? 3 : 5; if (i % 18) { x.beginPath(); x.moveTo(0, -246); x.lineTo(0, i % 6 ? -232 : -222); x.stroke(); } x.restore(); }
    for (const [i, l] of ['N', 'E', 'S', 'W'].entries()) { x.save(); x.rotate(i * 90 * DEG); x.fillStyle = i ? '#d8351f' : '#ffb39a'; x.font = `700 ${i ? 46 : 58}px "B612"`; x.fillText(l, 0, -216); x.restore(); }
    x.save(); x.rotate(-SITE.magnetic * DEG); x.fillStyle = '#ffe2b0'; x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 22, a = i * 36 * DEG; x.lineTo(Math.sin(a) * r, -164 - Math.cos(a) * r); } x.fill(); x.restore();
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = 8; this.ring = new THREE.Mesh(new THREE.CircleGeometry(0.0184, 48), new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, color: new THREE.Color(0.62, 0.62, 0.62) })); this.ring.position.z = 0.0002; dial.add(this.ring);
    this.ring.name = 'ring'; body.wear(() => { const g = fore.clone(true); this.rings.push(g.getObjectByName('ring')!); return g; });
  }
  private ring!: THREE.Mesh;
  /** Turns the compass ring for the way you face. `yaw` is 0 facing true north and grows as you turn left. */
  heading(yaw: number) { for (const r of this.rings) r.rotation.z = -(yaw + SITE.magnetic * DEG); }
  /** Redraws the watch when the minute changes. */
  time(hm: string, day: string) {
    const s = hm + day; if (s === this.shown) return; this.shown = s; const c = this.ctx; c.fillStyle = '#080404'; c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#ff4a30'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 48px "B612"'; c.fillText(hm, 128, 124, 134); c.fillStyle = '#d8351f'; c.font = '700 21px "B612"'; c.fillText(day, 128, 160, 96); this.face.needsUpdate = true;
  }
}
function strap() { const s = new THREE.Shape(); s.absellipse(0, 0, 0.0345, 0.0345, 0, Math.PI * 2, false, 0); const h = new THREE.Path(); h.absellipse(0, 0, 0.0325, 0.0325, 0, Math.PI * 2, true, 0); s.holes.push(h); return new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, 0.017); }
