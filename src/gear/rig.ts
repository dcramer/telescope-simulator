import * as THREE from 'three';
import { clamp, DEG } from '../core/noise';
import { POLE, SITE } from '../sky/ephem';
import * as B from './models';
import { EYEPIECES, FINDERS, HEADS, PART, SCOPES, type EyepieceId, type FinderId, type HeadId, type ScopeId } from './specs';

export type Model = { group: THREE.Group; extra: any };
/** Builds the display model for any part, with its origin where it attaches. */
export function buildPart(id: string): Model {
  const p = PART[id];
  switch (p.kind) {
    case 'base': { const m = id === 'dobBase' ? B.buildDobBase() : B.buildTripod(id === 'heavyTripod'); return { group: m.group, extra: m }; }
    case 'head': { const m = id === 'altaz' ? B.buildAltaz() : B.buildEq(id === 'heavyEq', HEADS[id as HeadId].saddle, SITE.lat * DEG); return { group: m.group, extra: m }; }
    case 'weight': return { group: B.buildWeight(p.mass), extra: null };
    case 'scope': { const m = B.buildScope(id as ScopeId); return { group: m.group, extra: m }; }
    case 'finder': { const m = B.buildFinder(id as FinderId); return { group: m.group, extra: m }; }
    case 'diagonal': { const m = B.buildDiagonal(); return { group: m.group, extra: m }; }
    case 'barlow': { const m = B.buildBarlow(); return { group: m.group, extra: m }; }
    case 'eyepiece': { const m = B.buildEyepiece(id as EyepieceId); return { group: m.group, extra: m }; }
    case 'filter': return { group: B.buildFilter(id), extra: null };
    default: return { group: B.buildMask(0.1), extra: null };
  }
}

export interface Fit { ok: boolean; why?: string }
const yes: Fit = { ok: true }, no = (why: string): Fit => ({ ok: false, why });

/** The telescope as it stands on the pad: what is fitted, how it is adjusted, and where it points. */
export class Rig {
  root = new THREE.Group(); private tilt = new THREE.Group();
  base = ''; head: HeadId | '' = ''; weights: string[] = []; scope: ScopeId | '' = ''; finder: FinderId | '' = ''; diagonal = false; barlow = false; eyepiece: EyepieceId | '' = ''; filter = ''; mask = false; capOn = true;
  a = 0; d = 0; swing = 0; dswing = 0;
  tiltX = 0; tiltZ = 0; polarAz = 0; polarAlt = 0; weightPos = 0.2; slide = 0; finderX = 0; finderY = 0; focus = 0;
  models: Record<string, Model>;
  flopped = 0; // time since the mount last let go
  constructor(models: Record<string, Model>) { this.models = models; this.root.add(this.tilt); }

  get simple() { return this.head === 'altaz' || this.base === 'dobBase'; }
  get equatorial() { return this.head === 'eq' || this.head === 'heavyEq'; }
  get nodes(): B.HeadModel | null { return this.base === 'dobBase' ? this.models.dobBase.extra.head : this.head ? this.models[this.head].extra : null; }
  get spec() { return this.scope ? SCOPES[this.scope] : null; }
  get headSpec() { return this.head ? HEADS[this.head] : null; }
  get ready() { return !!(this.scope && this.eyepiece && (this.diagonal || !this.spec!.diagonal)); }
  parts() { return [this.base, this.head, ...this.weights, this.scope, this.finder, this.diagonal ? 'diagonal' : '', this.barlow ? 'barlow' : '', this.eyepiece, this.filter, this.mask ? 'mask' : ''].filter(Boolean); }

  /** Can this go on now, and if not, why not? */
  fit(id: string): Fit {
    const p = PART[id], s = this.spec;
    switch (p.kind) {
      case 'base': return this.base ? no('There is already something on the pad') : yes;
      case 'head':
        if (!this.base) return no('This needs a tripod first'); if (this.head || this.base === 'dobBase') return no('There is already a mount on it');
        if ((id === 'heavyEq') !== (this.base === 'heavyTripod')) return no(id === 'heavyEq' ? 'This needs the heavy tripod' : 'The heavy tripod only fits the heavy equatorial mount'); return yes;
      case 'weight': if (this.head !== p.ref) return no(p.ref === 'eq' ? 'This fits the equatorial mount' : 'This fits the heavy equatorial mount'); return this.weights.length >= HEADS[p.ref as HeadId].weights ? no('The bar is full') : yes;
      case 'scope': {
        if (this.scope) return no('There is already a telescope on it'); if (id === 'dob') return this.base === 'dobBase' ? yes : no('The Big Tub 8 sits in the Dobsonian base'); if (this.base === 'dobBase') return no('The Dobsonian base only fits the Big Tub 8');
        if (!this.head) return no('This needs a mount first'); const h = HEADS[this.head]; return p.mass > h.payload ? no(`This telescope weighs ${p.mass} kg. This mount can only carry ${h.payload} kg. Use the heavy mount`) : yes; }
      case 'finder': return !s ? no('This needs a telescope first') : this.finder ? no('There is already a finder on it') : yes;
      case 'diagonal': return !s ? no('This needs a telescope first') : !s.diagonal ? no('This telescope does not need one. Its eyepiece is already on the side') : this.diagonal ? no('It already has one') : this.eyepiece || this.barlow ? no('Take the eyepiece out first') : yes;
      case 'barlow': return !s ? no('This needs a telescope first') : s.diagonal && !this.diagonal ? no('Fit the star diagonal first') : this.eyepiece ? no('Take the eyepiece out first. The Barlow goes in before it') : this.barlow ? no('It already has one') : yes;
      case 'eyepiece': if (id === 'e40' && s && !this.eyepiece && (this.barlow || s.id === 'mak')) return no(`The 40 mm has a wide 2-inch barrel. ${this.barlow ? 'The Barlow' : 'This telescope'} only takes 1.25-inch eyepieces`); return !s ? no('This needs a telescope first') : s.diagonal && !this.diagonal ? no('Fit the star diagonal first') : this.eyepiece ? no('Take the other eyepiece out first') : yes;
      case 'filter': return !this.eyepiece ? no('Filters screw into an eyepiece. Put an eyepiece in first') : this.filter ? no('Unscrew the other filter first') : yes;
      default: return !s ? no('This goes on the front of a telescope') : this.capOn ? no('Take the dust cap off first') : this.mask ? no('It is already on') : yes;
    }
  }
  /** Where a part would sit, as an object to parent it to. */
  socket(id: string): THREE.Object3D {
    const p = PART[id], n = this.nodes, sm = this.scope ? (this.models[this.scope].extra as B.ScopeModel) : null, port = () => (this.diagonal ? this.models.diagonal.extra.out : sm!.port);
    switch (p.kind) { case 'base': return this.tilt; case 'head': return this.models[this.base].extra.top; case 'weight': return n!.bar!; case 'scope': return n!.saddle; case 'finder': return sm!.finder; case 'diagonal': return sm!.port; case 'barlow': return port(); case 'eyepiece': return this.barlow ? this.models.barlow.extra.out : port(); case 'filter': return this.models[this.eyepiece].group; default: return sm!.front; }
  }
  attach(id: string) {
    const p = PART[id], g = this.models[id].group, first = p.kind === 'eyepiece' ? this.eyepiece : p.kind === 'filter' ? this.filter : ''; if (first) this.detach(first);
    if (p.kind === 'mask') this.sizeMask();
    this.socket(id).add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1);
    const r = () => Math.random() * 2 - 1;
    switch (p.kind) {
      case 'base': this.base = id; if (id !== 'dobBase') { const an = Math.random() * 6.28; this.tiltX = Math.cos(an) * 2.6 * DEG; this.tiltZ = Math.sin(an) * 2.6 * DEG; } else { this.tiltX = this.tiltZ = 0; this.a = 0; this.d = 35 * DEG; } break;
      case 'head': this.head = id as HeadId; this.weightPos = HEADS[this.head].bar[1] * 0.8; if (this.equatorial) { this.a = -90 * DEG; this.d = 0; this.polarAz = (1.6 + Math.random() * 1.2) * (Math.random() < 0.5 ? -1 : 1) * DEG; this.polarAlt = (1.2 + Math.random()) * (Math.random() < 0.5 ? -1 : 1) * DEG; } else { this.a = 0; this.d = 0; this.polarAz = this.polarAlt = 0; } break;
      case 'weight': this.weights.push(id); break;
      case 'scope': this.scope = id as ScopeId; this.slide = id === 'dob' ? 0 : (Math.random() < 0.5 ? -1 : 1) * (0.035 + Math.random() * 0.025); this.capOn = true; (this.models[id].extra as B.ScopeModel).cap.visible = true; this.focus = 5 * r() + 6; break;
      case 'finder': this.finder = id as FinderId; { const e = id === 'finder850' ? 1.1 : 1.8, an = Math.random() * 6.28; this.finderX = Math.cos(an) * e * DEG; this.finderY = Math.sin(an) * e * DEG; } break;
      case 'diagonal': this.diagonal = true; break; case 'barlow': this.barlow = true; break; case 'eyepiece': this.eyepiece = id as EyepieceId; break;
      case 'filter': this.filter = id; g.position.y = -0.0265; break; case 'mask': this.mask = true; break;
    }
    this.pose();
  }
  /** Parts that must come off before this one can. */
  blocker(id: string): Fit {
    const k = PART[id].kind;
    if (k === 'base' && (this.head || this.scope)) return no('Take off what is on top of it first'); if (k === 'head' && this.scope) return no('Take the telescope off first'); if (k === 'scope') { const on = this.eyepiece ? 'eyepiece' : this.barlow ? 'Barlow' : this.diagonal ? 'diagonal' : this.finder ? 'finder' : this.mask ? 'mask' : ''; if (on) return no(`Take the ${on} off first`); } if (k === 'eyepiece' && this.filter) return no('Unscrew the filter first'); if (k === 'head' && this.weights.length) return no('Take the counterweights off first');
    if (k === 'diagonal' && (this.eyepiece || this.barlow)) return no('Take the eyepiece out first'); if (k === 'barlow' && this.eyepiece) return no('Take the eyepiece out first'); return yes;
  }
  /** Removes a part, and anything riding on it. Returns every id that came off. */
  detach(id: string): string[] {
    const out: string[] = [], k = PART[id].kind;
    if (k === 'scope') for (const x of [this.mask ? 'mask' : '', this.filter, this.eyepiece, this.barlow ? 'barlow' : '', this.diagonal ? 'diagonal' : '', this.finder].filter(Boolean)) out.push(...this.detach(x)); if (k === 'eyepiece' && this.filter) out.push(...this.detach(this.filter));
    this.models[id].group.removeFromParent(); out.push(id);
    switch (k) { case 'base': this.base = ''; break; case 'head': this.head = ''; break; case 'weight': this.weights = this.weights.filter((w) => w !== id); break; case 'scope': this.scope = ''; break; case 'finder': this.finder = ''; break; case 'diagonal': this.diagonal = false; break; case 'barlow': this.barlow = false; break; case 'eyepiece': this.eyepiece = ''; break; case 'filter': this.filter = ''; break; case 'mask': this.mask = false; }
    this.pose(); return out;
  }
  private maskFor = ''; private sizeMask() { if (this.maskFor === this.scope) return; this.maskFor = this.scope; const g = this.models.mask.group; g.clear(); g.add(B.buildMask(SCOPES[this.scope as ScopeId].r + (this.scope === 'refractor' ? 0.0085 : 0.004))); }
  setCap(on: boolean) { this.capOn = on; if (this.scope) (this.models[this.scope].extra as B.ScopeModel).cap.visible = on; }

  // ---- weights and balance ----------------------------------------------------------------------
  /** Turning force on the RA axis in kg·m; positive means the tube side is heavier. */
  raTorque() {
    if (!this.equatorial) return 0; const h = HEADS[this.head as HeadId]; let t = 0;
    if (this.scope) { const s = SCOPES[this.scope], arm = h.saddle + (this.models[this.scope].extra as B.ScopeModel).axis; t += arm * this.loadMass(); void s; }
    this.weights.forEach((_, i) => { t -= h.weightMass * (this.weightPos + i * h.weightStep); }); return t;
  }
  private loadMass() { return this.parts().filter((p) => ['scope', 'finder', 'diagonal', 'barlow', 'eyepiece', 'filter', 'mask'].includes(PART[p].kind)).reduce((n, p) => n + PART[p].mass, 0); }
  /** Turning force on the declination axis; positive means front-heavy. */
  decTorque() {
    if (!this.scope || this.base === 'dobBase') return 0; const s = SCOPES[this.scope], m = this.models[this.scope].extra as B.ScopeModel, at = (o: THREE.Object3D, mass: number) => mass * (-o.position.z + this.slide); let t = s.mass * (s.cg + this.slide);
    if (this.finder) t += FINDERS[this.finder].mass * (-m.finder.parent!.position.z + this.slide); t += at(m.port, (this.diagonal ? 0.35 : 0) + (this.barlow ? 0.2 : 0) + (this.eyepiece ? EYEPIECES[this.eyepiece].mass : 0)); if (this.mask) t += at(m.front, 0.05); return t;
  }
  get raTolerance() { return this.head === 'heavyEq' ? 0.32 : 0.1; }
  get decTolerance() { return this.scope ? 0.02 + SCOPES[this.scope].mass * 0.006 : 0.05; }
  get balanced() { return !this.equatorial || (Math.abs(this.raTorque()) < this.raTolerance && Math.abs(this.decTorque()) < this.decTolerance); }
  /** 0 when balanced, 1 when the motors are struggling. */
  get strain() { return this.equatorial && this.scope ? clamp(Math.max(Math.abs(this.raTorque()) / HEADS[this.head as HeadId].slip, Math.abs(this.decTorque()) / (SCOPES[this.scope].mass * 0.09)) - 0.12) : 0; }
  get slipping() { return this.equatorial && Math.abs(this.raTorque()) > HEADS[this.head as HeadId].slip; }

  // ---- pointing ---------------------------------------------------------------------------------
  pose() {
    this.tilt.rotation.set(this.tiltX, 0, this.tiltZ); const n = this.nodes;
    if (this.base && this.base !== 'dobBase') { const b = this.models[this.base].extra as B.BaseModel, k = b.bubbleR! / (2.6 * DEG); let bx = this.tiltZ * k, bz = -this.tiltX * k; const l = Math.hypot(bx, bz), m = b.bubbleR!; if (l > m) { bx *= m / l; bz *= m / l; } b.bubble!.position.x = bx; b.bubble!.position.z = (b.view!.position.z - 0.05) + bz; }
    if (n) {
      n.az.rotation.y = this.polarAz; if (this.equatorial) n.alt.rotation.x = -(Math.PI / 2 - SITE.lat * DEG) + this.polarAlt; n.ra.rotation.y = this.a + this.swing; n.dec.rotation.x = this.d + this.dswing;
      if (this.equatorial) { const h = HEADS[this.head as HeadId]; this.weights.forEach((w, i) => { this.models[w].group.position.y = this.weightPos + i * h.weightStep; }); } if (this.scope) this.models[this.scope].group.position.z = -this.slide;
    }
    this.root.updateMatrixWorld(true);
  }
  polarAxis(out = new THREE.Vector3()) { const n = this.nodes!; return out.set(0, 1, 0).transformDirection(n.alt.matrixWorld); }
  polarError() { return this.equatorial ? this.polarAxis().angleTo(POLE) : Math.PI / 2; }
  get tiltAngle() { return Math.hypot(this.tiltX, this.tiltZ); }
  pointing() { const g = this.scope ? this.models[this.scope].group : null; if (!g) return null; const e = g.matrixWorld; return { dir: new THREE.Vector3(0, 0, -1).transformDirection(e), up: new THREE.Vector3(0, 1, 0).transformDirection(e), eye: new THREE.Vector3().setFromMatrixPosition((this.models[this.scope].extra as B.ScopeModel).front.matrixWorld) }; }
  /** Direction the finder is looking, which is not quite the tube's until you line it up. */
  finderPointing() { const p = this.pointing(); if (!p) return null; const right = p.dir.clone().cross(p.up); p.dir.addScaledVector(right, Math.tan(this.finderX)).addScaledVector(p.up, Math.tan(this.finderY)).normalize(); return p; }

  /** Axis angles that would aim the tube along a world direction. `ideal` assumes perfect polar alignment, as the hand controller does. */
  solve(dir: THREE.Vector3, ideal = false): { a: number; d: number } | null {
    const n = this.nodes; if (!n) return null; const q = new THREE.Quaternion();
    if (ideal && this.equatorial) q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -(Math.PI / 2 - SITE.lat * DEG)); else n.alt.getWorldQuaternion(q);
    const u = dir.clone().applyQuaternion(q.invert());
    if (!this.equatorial) { const d = clamp(Math.asin(clamp(u.y, -1, 1)), -4 * DEG, 90 * DEG); let a = Math.atan2(-u.x, -u.z); while (a - this.a > Math.PI) a -= 2 * Math.PI; while (a - this.a < -Math.PI) a += 2 * Math.PI; return { a, d }; }
    const b = Math.acos(clamp(u.y, -1, 1)); let best: { a: number; d: number } | null = null, score = 1e9;
    for (const s of [1, -1]) for (const w of [-2, 0, 2]) { const a = Math.atan2(s * u.x, s * u.z) + w * Math.PI; if (a < -192 * DEG || a > 12 * DEG) continue; const c = Math.max(Math.abs(a - this.a), Math.abs(s * b - this.d)); if (c < score) { score = c; best = { a, d: s * b }; } } return best;
  }
  /** Moves the tube so the view shifts by (x, y) radians: right and up as seen along the tube. */
  nudge(x: number, y: number) {
    const p = this.pointing(); if (!p) return; const right = p.dir.clone().cross(p.up).normalize(), e = 1e-4, a0 = this.a, d0 = this.d, at = (a: number, d: number) => { this.a = a; this.d = d; this.pose(); return this.pointing()!.dir; };
    const ja = at(a0 + e, d0).sub(p.dir).divideScalar(e), jd = at(a0, d0 + e).sub(p.dir).divideScalar(e), m = [ja.dot(right), jd.dot(right), ja.dot(p.up), jd.dot(p.up)];
    // damped least squares: near the pole or zenith one axis barely moves the view
    const l = 0.004, A = m[0] * m[0] + m[2] * m[2] + l, C = m[0] * m[1] + m[2] * m[3], D = m[1] * m[1] + m[3] * m[3] + l, bx = m[0] * x + m[2] * y, by = m[1] * x + m[3] * y, det = A * D - C * C;
    this.setAngles(a0 + (D * bx - C * by) / det, d0 + (A * by - C * bx) / det);
  }
  setAngles(a: number, d: number) { if (this.equatorial) { this.a = clamp(a, -195 * DEG, 15 * DEG); this.d = clamp(d, -150 * DEG, 150 * DEG); } else { this.a = a; this.d = clamp(d, -4 * DEG, 90 * DEG); } this.pose(); }

  // ---- optics -----------------------------------------------------------------------------------
  get power() { return this.scope && this.eyepiece ? (SCOPES[this.scope].focal / EYEPIECES[this.eyepiece].f) * (this.barlow ? 2 : 1) : 0; }
  get field() { return this.eyepiece ? EYEPIECES[this.eyepiece].afov / this.power : 0; }
  /** Drawtube position that would be sharp with the parts now fitted. */
  get bestFocus() { return (this.eyepiece ? EYEPIECES[this.eyepiece].shift : 0) + (this.barlow ? 1.3 : 0) + (this.filter ? 0.15 : 0); }
  get focusError() { return this.focus - this.bestFocus; }
  eyeFrame() { return this.eyepiece ? (this.models[this.eyepiece].extra.eye as THREE.Object3D) : null; }
}
