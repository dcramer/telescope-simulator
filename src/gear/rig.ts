import * as THREE from 'three';
import { clamp, DEG } from '../core/noise';
import { POLE, SITE } from '../sky/ephem';
import * as B from './models';
import { buildCompass, buildController, buildFlashlight, buildHeadlamp } from './tools';
import { EYEPIECES, FINDERS, HEADS, PART, SCOPES, type EyepieceId, type FinderId, type HeadId, type ScopeId } from './specs';

/** Where the hand controller hangs on the mount. */
export const PAD_REST = { p: new THREE.Vector3(0, -0.07, 0.115), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.12, 0, 0)) };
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
    case 'control': { const { group, ...extra } = buildController(); return { group, extra }; }
    case 'tool': return id === 'headlamp' ? buildHeadlamp() : id === 'flashlight' ? buildFlashlight() : buildCompass();
    default: return { group: B.buildMask(0.1), extra: null };
  }
}

/** Shortest distance between two line segments. */
function gap(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3) { const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b; let s = den > 1e-9 ? clamp((b * f - c * e) / den) : 0, t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); } return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t)); }
const STRAIGHT = { x: 0, y: 0 };
export interface Fit { ok: boolean; why?: string }
const yes: Fit = { ok: true }, no = (why: string): Fit => ({ ok: false, why });

/** The telescope as it stands on the pad: what is fitted, how it is adjusted, and where it points. */
export class Rig {
  root = new THREE.Group(); private tilt = new THREE.Group();
  base = ''; head: HeadId | '' = ''; weights: string[] = []; scope: ScopeId | '' = ''; finder: FinderId | '' = ''; diagonal = false; barlow = false; eyepiece: EyepieceId | '' = ''; controller = false; mask = false;
  /** Which filter is screwed into which eyepiece. It stays on when the eyepiece comes out. */
  filterOf: Record<string, string> = {}; get filter() { return (this.eyepiece && this.filterOf[this.eyepiece]) || ''; }
  screw(filter: string, eyepiece: string) { this.filterOf[eyepiece] = filter; const g = this.models[filter].group; this.models[eyepiece].group.add(g); g.position.set(0, -0.0265, 0); g.quaternion.identity(); g.scale.setScalar(1); }
  capOn = true;
  a = 0; d = 0; swing = 0; dswing = 0;
  tiltX = 0; tiltZ = 0; polarAz = 0; polarAlt = 0; /** where the side bolts are centred: wherever you last turned the mount to */ boltAz = 0; weightAt: Record<string, number> = {}; slide = 0; finderX = 0; finderY = 0; focus = 0;
  models: Record<string, Model>;
  flopped = 0; // time since the mount last let go
  constructor(models: Record<string, Model>) { this.models = models; this.root.add(this.tilt); }

  get simple() { return this.head === 'altaz' || this.base === 'dobBase'; }
  get equatorial() { return this.head === 'eq' || this.head === 'heavyEq'; }
  get nodes(): B.HeadModel | null { return this.base === 'dobBase' ? this.models.dobBase.extra.head : this.head ? this.models[this.head].extra : null; }
  get spec() { return this.scope ? SCOPES[this.scope] : null; }
  get headSpec() { return this.head ? HEADS[this.head] : null; }
  get ready() { return !!(this.scope && this.eyepiece && (this.diagonal || !this.spec!.diagonal)); }
  /** Is the finder pointing where the telescope points, near enough to use? */
  get finderTrue() { return !!this.finder && Math.hypot(this.finderX, this.finderY) < (this.finder === 'finder850' ? 0.16 : 0.3) * DEG; }
  parts() { return [this.base, this.head, this.controller ? 'controller' : '', ...this.weights, this.scope, this.finder, this.diagonal ? 'diagonal' : '', this.barlow ? 'barlow' : '', this.eyepiece, this.filter, this.mask ? 'mask' : ''].filter(Boolean); }

  /** The four hand screws under the mount: 0 is loose, 1 is tight. */
  screws = [0, 0, 0, 0];
  get screwed() { return !this.head || this.base === 'dobBase' ? 4 : this.screws.filter((x) => x >= 1).length; }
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
      case 'tool': return no('');
      case 'filter': return no('Filters screw into the bottom of an eyepiece. Take an eyepiece in your other hand first');
      case 'control': return !this.equatorial ? no('This plugs into an equatorial mount') : this.controller ? no('It is already plugged in') : yes;
      default: return !s ? no('This goes on the front of a telescope') : this.capOn ? no('Take the dust cap off first') : this.mask ? no('It is already on') : yes;
    }
  }
  /** Where a part would sit, as an object to parent it to. */
  socket(id: string): THREE.Object3D {
    const p = PART[id], n = this.nodes, sm = this.scope ? (this.models[this.scope].extra as B.ScopeModel) : null, port = () => (this.diagonal ? this.models.diagonal.extra.out : sm!.port);
    switch (p.kind) { case 'base': return this.tilt; case 'head': return this.models[this.base].extra.top; case 'weight': return n!.bar!; case 'scope': return n!.saddle; case 'finder': return sm!.finder; case 'diagonal': return sm!.port; case 'barlow': return port(); case 'eyepiece': return this.barlow ? this.models.barlow.extra.out : port(); case 'filter': return this.models[this.eyepiece].group; case 'control': return n!.az; default: return sm!.front; }
  }
  attach(id: string) {
    const p = PART[id], g = this.models[id].group, first = p.kind === 'eyepiece' ? this.eyepiece : ''; if (first) this.detach(first);
    if (p.kind === 'mask') this.sizeMask();
    this.socket(id).add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1);
    const r = () => Math.random() * 2 - 1;
    switch (p.kind) {
      case 'base': this.base = id; if (id !== 'dobBase') { const an = Math.random() * 6.28; this.tiltX = Math.cos(an) * 2.6 * DEG; this.tiltZ = Math.sin(an) * 2.6 * DEG; } else { this.tiltX = this.tiltZ = 0; this.a = 0; this.d = 35 * DEG; } break;
      case 'head': this.head = id as HeadId; this.screws.fill(0); if (this.equatorial) { this.a = -90 * DEG; this.d = 0; this.polarAz = (35 + Math.random() * 45) * (Math.random() < 0.5 ? -1 : 1) * DEG; this.polarAlt = (7 + Math.random() * 7) * (Math.random() < 0.5 ? -1 : 1) * DEG; } else { this.a = 0; this.d = 0; this.polarAz = this.polarAlt = 0; } this.boltAz = this.polarAz; break;
      case 'weight': { const [a, b] = this.nextWeight(); this.weightAt[id] = Math.min(b, this.weights.length ? a + 0.015 : b * 0.6); this.weights.push(id); this.slideWeights(0); break; }
      case 'scope': this.scope = id as ScopeId; this.slide = id === 'dob' ? 0 : (Math.random() < 0.5 ? -1 : 1) * (0.035 + Math.random() * 0.025); this.capOn = true; (this.models[id].extra as B.ScopeModel).cap.visible = true; this.focus = 5 * r() + 6; break;
      case 'finder': this.finder = id as FinderId; { const e = !this.finderLoose ? 0 : id === 'finder850' ? 0.75 : 1.1, an = Math.random() * 6.28, was = this.finderAt[this.scope + id]; if (was) [this.finderX, this.finderY] = was; else { this.finderX = Math.cos(an) * e * DEG; this.finderY = Math.sin(an) * e * DEG; } } break;
      case 'diagonal': this.diagonal = true; break; case 'barlow': this.barlow = true; break; case 'eyepiece': this.eyepiece = id as EyepieceId; break;
      case 'filter': this.screw(id, this.eyepiece); break; case 'control': this.controller = true; g.position.copy(PAD_REST.p); g.quaternion.copy(PAD_REST.q); break; case 'mask': this.mask = true; break;
    }
    this.pose();
  }
  /** How far down the bar, in metres, the next weight can sit. Weights cannot pass each other. */
  nextWeight(): [number, number] { const h = this.headSpec!, l = this.weights[this.weights.length - 1]; return [l ? this.weightAt[l] + h.weightStep : h.bar[0], h.bar[1]]; }
  /** Slides the outermost weight. Going up the bar it pushes the others ahead of it. */
  slideWeights(by: number) { const h = this.headSpec!, W = this.weights, n = W.length; if (!n) return; const last = W[n - 1]; this.weightAt[last] = clamp(this.weightAt[last] + by, h.bar[0] + (n - 1) * h.weightStep, h.bar[1]); for (let i = n - 2; i >= 0; i--) this.weightAt[W[i]] = Math.min(this.weightAt[W[i]], this.weightAt[W[i + 1]] - h.weightStep); }
  /** Slides one weight by itself, until it touches the next weight or a stop. Returns true if something stopped it. */
  slideWeight(id: string, by: number) { const h = this.headSpec!, W = this.weights, i = W.indexOf(id); if (i < 0) return false; const lo = i ? this.weightAt[W[i - 1]] + h.weightStep : h.bar[0], hi = i < W.length - 1 ? this.weightAt[W[i + 1]] - h.weightStep : h.bar[1], to = this.weightAt[id] + by; this.weightAt[id] = clamp(to, lo, Math.max(lo, hi)); return Math.abs(this.weightAt[id] - to) > 1e-9; }
  /** Packs the weights together with the first at `p`. */
  packWeights(p: number) { this.weights.forEach((w, i) => { this.weightAt[w] = p + i * this.headSpec!.weightStep; }); }
  /** Parts that must come off before this one can. */
  blocker(id: string): Fit {
    const k = PART[id].kind;
    if (k === 'base' && (this.head || this.scope)) return no('Take off what is on top of it first'); if (k === 'head' && this.scope) return no('Take the telescope off first'); if (k === 'head' && this.screws.some((x) => x > 0)) return no('Undo its hand screws first'); if (k === 'scope') { const on = this.eyepiece ? 'eyepiece' : this.barlow ? 'Barlow' : this.diagonal ? 'diagonal' : this.finder ? 'finder' : this.mask ? 'mask' : ''; if (on) return no(`Take the ${on} off first`); } if (k === 'head' && this.controller) return no('Unplug the hand controller first'); if (k === 'weight' && this.weights[this.weights.length - 1] !== id) return no('Take off the weight nearest the end first'); if (k === 'head' && this.weights.length) return no('Take the counterweights off first');
    if (k === 'diagonal' && (this.eyepiece || this.barlow)) return no('Take the eyepiece out first'); if (k === 'barlow' && this.eyepiece) return no('Take the eyepiece out first'); return yes;
  }
  /** Removes a part, and anything riding on it. Returns every id that came off. */
  detach(id: string): string[] {
    const out: string[] = [], k = PART[id].kind;
    if (k === 'scope') for (const x of [this.mask ? 'mask' : '', this.eyepiece, this.barlow ? 'barlow' : '', this.diagonal ? 'diagonal' : '', this.finder].filter(Boolean)) out.push(...this.detach(x));
    this.models[id].group.removeFromParent(); out.push(id);
    switch (k) { case 'base': this.base = ''; break; case 'head': this.head = ''; this.screws.fill(0); break; case 'weight': this.weights = this.weights.filter((w) => w !== id); delete this.weightAt[id]; break; case 'scope': this.scope = ''; break; case 'finder': this.finderAt[this.scope + id] = [this.finderX, this.finderY]; this.finder = ''; break; case 'diagonal': this.diagonal = false; break; case 'barlow': this.barlow = false; break; case 'eyepiece': this.eyepiece = ''; break; case 'filter': for (const e in this.filterOf) if (this.filterOf[e] === id) delete this.filterOf[e]; break; case 'control': this.controller = false; break; case 'mask': this.mask = false; }
    this.pose(); return out;
  }
  private maskFor = ''; private sizeMask() { if (this.maskFor === this.scope) return; this.maskFor = this.scope; const g = this.models.mask.group; g.clear(); g.add(B.buildMask(SCOPES[this.scope as ScopeId].r + (this.scope === 'refractor' ? 0.0085 : 0.004))); }
  /** How far each telescope's mirrors are out of line, as a push across the view. A hard knock moves them. */
  collimation: Record<string, { x: number; y: number }> = {};
  get mirrors() { return (this.scope && this.collimation[this.scope]) || STRAIGHT; }
  /** Finders go back on nearly where they were, so each telescope only needs lining up once. */
  /** Finders go on already lined up, except in the lesson that teaches it. A hard knock still moves them. */
  finderLoose = false;
  private finderAt: Record<string, [number, number]> = {}; forgetFinders() { this.finderAt = {}; }
  setCap(on: boolean) { this.capOn = on; if (this.scope) (this.models[this.scope].extra as B.ScopeModel).cap.visible = on; }

  // ---- weights and balance ----------------------------------------------------------------------
  /** Turning force on the RA axis in kg·m; positive means the tube side is heavier. */
  raTorque() {
    if (!this.equatorial) return 0; const h = HEADS[this.head as HeadId]; let t = 0;
    if (this.scope) { const s = SCOPES[this.scope], arm = h.saddle + (this.models[this.scope].extra as B.ScopeModel).axis; t += arm * this.loadMass(); void s; }
    for (const w of this.weights) t -= h.weightMass * this.weightAt[w]; return t;
  }
  private loadMass() { return this.parts().filter((p) => ['scope', 'finder', 'diagonal', 'barlow', 'eyepiece', 'filter', 'mask'].includes(PART[p].kind)).reduce((n, p) => n + PART[p].mass, 0); }
  /** Turning force of gravity on the RA axis as it stands now, in kg·m. None when the heavy side already hangs straight down. */
  get pull() { const n = this.nodes; if (!this.equatorial || !n) return 0; const arm = new THREE.Vector3(1, 0, 0).transformDirection(n.ra.matrixWorld); return this.raTorque() * arm.cross(new THREE.Vector3(0, -1, 0)).dot(this.polarAxis()); }
  /** The heavy side already hangs down, so nothing is left to fall. */
  get settled() { const n = this.nodes; if (!n) return true; const arm = new THREE.Vector3(1, 0, 0).transformDirection(n.ra.matrixWorld); return arm.y * Math.sign(this.raTorque()) < -0.2; }
  /** Resistance to turning about the RA axis, in kg·m². */
  get inertia() { const h = HEADS[this.head as HeadId]; return 0.5 + this.loadMass() * (h.saddle + 0.16) ** 2 + this.weights.reduce((n, w) => n + h.weightMass * this.weightAt[w] ** 2, 0); }
  /** Turning force on the declination axis; positive means front-heavy. */
  decTorque() {
    if (!this.scope || this.base === 'dobBase') return 0; const s = SCOPES[this.scope], m = this.models[this.scope].extra as B.ScopeModel, at = (o: THREE.Object3D, mass: number) => mass * (-o.position.z + this.slide); let t = s.mass * (s.cg + this.slide);
    if (this.finder) t += FINDERS[this.finder].mass * (-m.finder.parent!.position.z + this.slide); t += at(m.port, (this.diagonal ? 0.35 : 0) + (this.barlow ? 0.2 : 0) + (this.eyepiece ? EYEPIECES[this.eyepiece].mass : 0)); if (this.mask) t += at(m.front, 0.05); return t;
  }
  get raTolerance() { return this.head === 'heavyEq' ? 0.32 : 0.1; }
  get decTolerance() { return this.scope ? 0.02 + SCOPES[this.scope].mass * 0.006 : 0.05; }
  get balanced() { return !this.equatorial || (Math.abs(this.raTorque()) < this.raTolerance && Math.abs(this.decTorque()) < this.decTolerance); }
  /** 0 when balanced, 1 when the motors are struggling. */
  get strain() { return this.equatorial && this.scope ? clamp(Math.max(Math.abs(this.raTorque()) / HEADS[this.head as HeadId].slip, Math.abs(this.decTorque()) / (SCOPES[this.scope].mass * 0.09)) - 0.25) : 0; }
  /** Too far out of balance for the clutch to hold in every position. */
  get slipping() { return this.equatorial && Math.abs(this.raTorque()) > HEADS[this.head as HeadId].slip; }

  // ---- pointing ---------------------------------------------------------------------------------
  pose() {
    this.tilt.rotation.set(this.tiltX, 0, this.tiltZ); const n = this.nodes;
    if (this.base && this.base !== 'dobBase') { const b = this.models[this.base].extra as B.BaseModel, k = b.bubbleR! / (2.6 * DEG); let bx = this.tiltZ * k, bz = -this.tiltX * k; const l = Math.hypot(bx, bz), m = b.bubbleR!; if (l > m) { bx *= m / l; bz *= m / l; } this.bubTo.set(bx, bz); }
    if (n) {
      n.screws.forEach((o, i) => { o.position.y = B.SCREW_UP * (1 - this.screws[i]); o.rotation.y = i * 1.7 - this.screws[i] * B.SCREW_TURNS * Math.PI * 2; });
      n.az.rotation.y = this.polarAz; if (this.equatorial) n.alt.rotation.x = -(Math.PI / 2 - SITE.lat * DEG) + this.polarAlt; n.ra.rotation.y = this.a + this.swing; n.dec.rotation.x = this.d + this.dswing;
      if (this.equatorial) for (const w of this.weights) this.models[w].group.position.y = this.weightAt[w]; if (this.scope) this.models[this.scope].group.position.z = -this.slide;
    }
    this.root.updateMatrixWorld(true);
  }
  polarAxis(out = new THREE.Vector3()) { const n = this.nodes!; return out.set(0, 1, 0).transformDirection(n.alt.matrixWorld); }
  private bubTo = new THREE.Vector2(); private bubV = new THREE.Vector2();
  /** The bubble drifts through thick liquid, so it lags behind the tripod and overshoots a little. */
  settleBubble(dt: number) { if (!this.base || this.base === 'dobBase') return; const b = this.models[this.base].extra as B.BaseModel, p = b.bubble!.position, z0 = b.view!.position.z - 0.05, m = b.bubbleR!; for (let n = Math.max(1, Math.ceil(dt / 0.008)), h = Math.min(dt, 0.1) / n; n--;) { this.bubV.x += ((this.bubTo.x - p.x) * 70 - this.bubV.x * 11) * h; this.bubV.y += ((this.bubTo.y - (p.z - z0)) * 70 - this.bubV.y * 11) * h; p.x += this.bubV.x * h; p.z += this.bubV.y * h; const l = Math.hypot(p.x, p.z - z0); if (l > m) { p.x *= m / l; p.z = z0 + (p.z - z0) * m / l; this.bubV.multiplyScalar(0.5); } } }
  /** Pointing north by compass, with the latitude set: close enough to see Polaris in the polar scope. */
  get facingNorth() { return Math.abs(this.polarAz) < 4 * DEG; }
  get latitudeSet() { return Math.abs(this.polarAlt) < 1.6 * DEG; }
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
    for (const s of [1, -1]) for (const w of [-2, 0, 2]) { const a = Math.atan2(s * u.x, s * u.z) + w * Math.PI; if (a < -192 * DEG || a > 12 * DEG) continue; const c = Math.max(Math.abs(a - this.a), Math.abs(s * b - this.d)) + (this.hits(a, s * b) ? 1e6 : 0); if (c < score) { score = c; best = { a, d: s * b }; } } return best;
  }
  private hits(a: number, d: number) { if (!this.scope) return false; const a0 = this.a, d0 = this.d; this.a = a; this.d = d; this.pose(); const h = this.clash(); this.a = a0; this.d = d0; this.pose(); return h; }
  /** Moves the tube so the view shifts by (x, y) radians: right and up as seen along the tube. */
  nudge(x: number, y: number) {
    const p = this.pointing(); if (!p) return; const right = p.dir.clone().cross(p.up).normalize(), e = 1e-4, a0 = this.a, d0 = this.d, at = (a: number, d: number) => { this.a = a; this.d = d; this.pose(); return this.pointing()!.dir; };
    const ja = at(a0 + e, d0).sub(p.dir).divideScalar(e), jd = at(a0, d0 + e).sub(p.dir).divideScalar(e), m = [ja.dot(right), jd.dot(right), ja.dot(p.up), jd.dot(p.up)];
    // damped least squares: near the pole or zenith one axis barely moves the view
    const l = 0.004, A = m[0] * m[0] + m[2] * m[2] + l, C = m[0] * m[1] + m[2] * m[3], D = m[1] * m[1] + m[3] * m[3] + l, bx = m[0] * x + m[2] * y, by = m[1] * x + m[3] * y, det = A * D - C * C;
    this.setAngles(a0 + (D * bx - C * by) / det, d0 + (A * by - C * bx) / det);
  }
  /** Turns the axes. Returns false, and stays put, if the tube would run into the tripod. */
  setAngles(a: number, d: number) {
    const a0 = this.a, d0 = this.d, was = this.equatorial && this.clash(); if (this.equatorial) { this.a = clamp(a, -285 * DEG, 105 * DEG); this.d = clamp(d, -150 * DEG, 150 * DEG); } else { this.a = a; this.d = clamp(d, -4 * DEG, 90 * DEG); } this.pose();
    if (this.equatorial && !was && this.clash()) { this.a = a0; this.d = d0; this.pose(); return false; } return true;
  }
  /** Is anything that swings touching a tripod leg or the ground? */
  clash() {
    if (!this.head || !this.base || this.base === 'dobBase') return false; const heavy = this.base === 'heavyTripod', T = this.tilt, w = (x: number, y: number, z: number) => T.localToWorld(new THREE.Vector3(x, y, z)), legs: [THREE.Vector3, THREE.Vector3][] = []; for (let i = 0; i < 3; i++) { const an = -Math.PI / 2 + i * 2.0944, f = heavy ? 0.62 : 0.54; legs.push([w(Math.cos(an) * 0.09, heavy ? 0.76 : 0.79, Math.sin(an) * 0.09), w(Math.cos(an) * f, 0.02, Math.sin(an) * f)]); }
    const hit = (p: THREE.Vector3, q: THREE.Vector3, r: number) => Math.min(p.y, q.y) < 0.03 + r * 0.3 || legs.some(([a, b]) => gap(p, q, a, b) < r + (heavy ? 0.03 : 0.022));
    if (this.scope) { const g = this.models[this.scope].group, m = this.models[this.scope].extra as B.ScopeModel, s = SCOPES[this.scope]; if (hit(g.localToWorld(m.front.position.clone()), g.localToWorld(new THREE.Vector3(m.front.position.x, m.front.position.y, m.front.position.z + s.len)), s.r)) return true; }
    if (this.weights.length) { const o = this.models[this.weights[this.weights.length - 1]].group, p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), u = new THREE.Vector3(1, 0, 0).transformDirection(o.matrixWorld).multiplyScalar(0.03); if (hit(p.clone().add(u), p.clone().sub(u), heavy ? 0.09 : 0.065)) return true; } return false;
  }

  // ---- optics -----------------------------------------------------------------------------------
  get power() { return this.scope && this.eyepiece ? (SCOPES[this.scope].focal / EYEPIECES[this.eyepiece].f) * (this.barlow ? 2 : 1) : 0; }
  get field() { return this.eyepiece ? EYEPIECES[this.eyepiece].afov / this.power : 0; }
  /** Drawtube position that would be sharp with the parts now fitted. */
  get bestFocus() { return (this.eyepiece ? EYEPIECES[this.eyepiece].shift : 0) + (this.barlow ? 1.3 : 0) + (this.filter ? 0.15 : 0); }
  get focusError() { return this.focus - this.bestFocus; }
  eyeFrame() { return this.eyepiece ? (this.models[this.eyepiece].extra.eye as THREE.Object3D) : null; }
}
