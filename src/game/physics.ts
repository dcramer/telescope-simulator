import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

type R = typeof RAPIER;
export interface Solid { x0: number; x1: number; z0: number; z1: number; y0?: number; y1?: number }
export interface Hit { id: string; mass: number; speed: number; pos: THREE.Vector3 }
interface Loose { body: RAPIER.RigidBody; group: THREE.Object3D; mass: number; v: THREE.Vector3; quiet: number }
// who bumps into what: fixed things, small loose gear, big loose gear, you
const FIXED = 1, SMALL = 2, BIG = 4, YOU = 8, groups = (is: number, hits: number) => (is << 16) | hits;
const DIRS = Array.from({ length: 90 }, (_, i) => { const y = 1 - (i + 0.5) / 45, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r] as const; });

/** The outermost points of everything drawn under `g`, in the space of `frame`. Skips anything under `skip`. */
export function outline(g: THREE.Object3D, frame: THREE.Matrix4, skip: Set<THREE.Object3D> = new Set()): Float32Array {
  const best = new Float32Array(DIRS.length).fill(-1e9), out = new Float32Array(DIRS.length * 3), v = new THREE.Vector3(), m = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (skip.has(o) || !o.visible) return; const p = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.attributes.position : null;
    if (p) { m.multiplyMatrices(frame, o.matrixWorld); const step = p.count > 30000 ? 3 : 1; for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m); for (let k = 0; k < DIRS.length; k++) { const d = DIRS[k], q = v.x * d[0] + v.y * d[1] + v.z * d[2]; if (q > best[k]) { best[k] = q; out[k * 3] = v.x; out[k * 3 + 1] = v.y; out[k * 3 + 2] = v.z; } } } }
    for (const c of o.children) walk(c);
  };
  walk(g); return out;
}

/** Everything that can fall, roll or be knocked over. Gear stays out of here until something sets it moving. */
export class Physics {
  private R!: R; private w!: RAPIER.World; private you!: RAPIER.RigidBody; private acc = 0; private hulls = new Map<string, Float32Array>(); loose = new Map<string, Loose>(); ready = false;
  onHit: (h: Hit) => void = () => {};
  async load(solids: Solid[], floors: Solid[]) {
    const R = (await import('@dimforge/rapier3d-compat')).default; await R.init(); this.R = R; this.w = new R.World({ x: 0, y: -9.81, z: 0 }); this.w.timestep = 1 / 120;
    const fixed = (s: Solid) => { const y0 = s.y0 ?? 0, y1 = s.y1 ?? 2.6; this.w.createCollider(R.ColliderDesc.cuboid((s.x1 - s.x0) / 2, (y1 - y0) / 2, (s.z1 - s.z0) / 2).setTranslation((s.x0 + s.x1) / 2, (y0 + y1) / 2, (s.z0 + s.z1) / 2).setFriction(0.85).setRestitution(0.12).setCollisionGroups(groups(FIXED, 0xffff))); };
    for (const s of floors) fixed({ y0: -1, ...s }); for (const s of solids) fixed(s);
    this.you = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -20, 0)); this.w.createCollider(R.ColliderDesc.capsule(0.55, 0.24).setCollisionGroups(groups(YOU, SMALL)), this.you); this.ready = true;
  }
  /** The shape a part collides with, worked out once while nothing is attached to it. */
  shape(id: string, g: THREE.Object3D) { let h = this.hulls.get(id); if (!h) { g.updateMatrixWorld(true); h = outline(g, g.matrixWorld.clone().invert()); this.hulls.set(id, h); } return h; }
  private body(p: THREE.Vector3, q: THREE.Quaternion) { return this.w.createRigidBody(this.R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setCcdEnabled(true).setLinearDamping(0.12).setAngularDamping(0.5)); }
  private hull(b: RAPIER.RigidBody, pts: Float32Array, mass: number, big: boolean) { const d = this.R.ColliderDesc.convexHull(pts) ?? this.R.ColliderDesc.ball(0.03); this.w.createCollider(d.setMass(mass).setFriction(0.75).setRestitution(0.14).setCollisionGroups(groups(big ? BIG : SMALL, big ? FIXED | SMALL | BIG : 0xffff)), b); }
  /** Lets go of one part where it is now. */
  add(id: string, g: THREE.Object3D, mass: number, v?: THREE.Vector3, spin?: THREE.Vector3) {
    this.remove(id); g.updateMatrixWorld(true); const p = new THREE.Vector3(), q = new THREE.Quaternion(); g.matrixWorld.decompose(p, q, new THREE.Vector3()); const b = this.body(p, q); this.hull(b, this.shape(id, g), Math.max(0.03, mass), mass > 3); if (v) b.setLinvel(v, true); if (spin) b.setAngvel(spin, true); this.loose.set(id, { body: b, group: g, mass, v: v?.clone() ?? new THREE.Vector3(), quiet: 0.12 }); return b;
  }
  /** Several parts that are still bolted together. `g` follows as one piece. */
  addAssembly(id: string, g: THREE.Object3D, parts: { pts: Float32Array; mass: number }[]) {
    this.remove(id); g.updateMatrixWorld(true); const p = new THREE.Vector3(), q = new THREE.Quaternion(); g.matrixWorld.decompose(p, q, new THREE.Vector3()); const b = this.body(p, q); let m = 0; for (const x of parts) { this.hull(b, x.pts, Math.max(0.02, x.mass), true); m += x.mass; } this.loose.set(id, { body: b, group: g, mass: m, v: new THREE.Vector3(), quiet: 0.05 }); return b;
  }
  push(id: string, impulse: THREE.Vector3, at: THREE.Vector3) { this.loose.get(id)?.body.applyImpulseAtPoint(impulse, at, true); }
  remove(id: string) { const l = this.loose.get(id); if (l) { this.w.removeRigidBody(l.body); this.loose.delete(id); } }
  clear() { for (const id of [...this.loose.keys()]) this.remove(id); }
  speed(id: string) { const l = this.loose.get(id); if (!l) return 0; const v = l.body.linvel(), a = l.body.angvel(); return Math.hypot(v.x, v.y, v.z) + Math.hypot(a.x, a.y, a.z) * 0.4; }
  velocity(id: string) { const b = this.loose.get(id)?.body; return b ? { v: new THREE.Vector3().copy(b.linvel() as THREE.Vector3), w: new THREE.Vector3().copy(b.angvel() as THREE.Vector3), com: new THREE.Vector3().copy(b.worldCom() as THREE.Vector3) } : null; }
  /** How far you can reach from `a` towards `b` before touching something solid. */
  reach(a: THREE.Vector3, b: THREE.Vector3) { const d = b.clone().sub(a), l = d.length(); if (!this.ready || l < 1e-4) return b.clone(); d.divideScalar(l); const h = this.w.castRay(new this.R.Ray(a, d), l + 0.15, true, undefined, groups(0xffff, FIXED)); return h ? a.clone().addScaledVector(d, Math.max(0.05, h.timeOfImpact - 0.15)) : b.clone(); }
  /** Height of whatever is under a point. */
  under(p: THREE.Vector3) { if (!this.ready) return 0; const h = this.w.castRay(new this.R.Ray(p, { x: 0, y: -1, z: 0 }), 5, true, undefined, groups(0xffff, FIXED)); return h ? p.y - h.timeOfImpact : 0; }
  step(dt: number, you: THREE.Vector3) {
    if (!this.ready) return; if (!this.loose.size) { this.acc = 0; return; } this.you.setNextKinematicTranslation({ x: you.x, y: you.y + 0.8, z: you.z }); this.acc = Math.min(this.acc + dt, 0.05); const h = this.w.timestep;
    while (this.acc >= h) {
      this.acc -= h; this.w.step();
      for (const [id, l] of this.loose) { const v = l.body.linvel(), dv = Math.hypot(v.x - l.v.x, v.y - l.v.y + 9.81 * h, v.z - l.v.z); l.v.set(v.x, v.y, v.z); l.quiet -= h; if (dv > 0.45 && l.quiet <= 0 && !l.body.isSleeping()) { l.quiet = 0.09; const p = l.body.translation(); this.onHit({ id, mass: l.mass, speed: dv, pos: new THREE.Vector3(p.x, p.y, p.z) }); } }
    }
    for (const l of this.loose.values()) { const p = l.body.translation(), q = l.body.rotation(); l.group.position.set(p.x, p.y, p.z); l.group.quaternion.set(q.x, q.y, q.z, q.w); l.group.updateMatrixWorld(true); }
  }
  get moving() { for (const l of this.loose.values()) if (!l.body.isSleeping()) return true; return false; }
}
