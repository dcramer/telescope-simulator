import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { DEG, clamp, lerp } from '../core/noise';
import { limitMag, OpticsRenderer, type Optic } from '../core/optics';
import { Pipeline } from '../core/pipeline';
import { box, canvasTex, Kit, rbox, cyl } from '../core/kit';
import { Sky, NAKED, STAR_LAYER, CHART_LAYER } from '../sky/sky';
import { TARGETS, type Target } from '../sky/catalog';
import { Ephemeris, POLE, SIDEREAL, vec } from '../sky/ephem';
import { SHED, TABLE, Yard } from '../world/yard';
import { HOUSE, LIGHTS } from '../world/house';
import { model, modelsReady } from '../world/things';
import { picturesReady } from '../core/surfaces';
import { loadTraced, traced } from '../world/traced';
import { againstSky, EYE, seen } from '../sky/light';
import { PAD_REST, Rig, buildPart, type Model } from '../gear/rig';
import { PORT } from '../gear/models';
import { mats } from '../gear/materials';
import { EYEPIECES, FINDERS, HEADS, PART, PARTS, SCOPES, focusStep, twoHanded, type EyepieceId, type ScopeId } from '../gear/specs';
import { buildLaser, Lead } from '../gear/tools';
import { SITE, localTime, localDate, nextPhase } from '../sky/ephem';
import { Body } from './body';
import { Arms, type Pose } from './arms';
import { outline, Physics } from './physics';
import { Pad, type Goal } from './pad';
import { Sound, type GearKind, type Surface, type Zone } from './audio';
import { Reticle } from './reticle';
import { CHOSEN, LESSONS, NIGHTS, SEASONS, MOONS, realNight, where, type Lesson, type MoonChoice, type Progress, type Season } from './lessons';
import { loadSkyTextures } from '../core/assets';

(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree; (THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree; THREE.Mesh.prototype.raycast = acceleratedRaycast;

export type Mode = 'title' | 'walk' | 'level' | 'balance' | 'polar' | 'eyepiece' | 'finder' | 'grab' | 'chair' | 'pad' | 'aim' | 'tilt';
interface Act { key: string; label: string; run: () => void }
interface Hover { objs: THREE.Object3D[]; acts: Act[]; note?: string; at?: THREE.Vector3; pose?: Pose }
interface Home { pos: THREE.Vector3; rot: THREE.Euler }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const store = { get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem('telescope.' + k) ?? '') as T; } catch { return d; } }, set(k: string, v: unknown) { try { localStorage.setItem('telescope.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
/** How much faster than real time the night runs while you walk about. */
export const CLOCK = 12;
const plain = (n: string) => n === 'Moon' ? 'the Moon' : n.replace(/^The /, 'the ');
const POLARIS = vec(37.9546, 89.2641);

export class Game {
  r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(68, 1, 0.03, 3000);
  pipe = new Pipeline(this.r); optics = new OpticsRenderer(this.pipe); sky = new Sky(); yard = new Yard(); sound = new Sound(); reticle = new Reticle(); rig!: Rig; models: Record<string, Model> = {};
  mode: Mode = 'title'; time = 0; /** testing only: multiplies the clock */ rate = 1; private speed = 1; over = false; paused = false;
  pos = V(-1, 0, -7.4); yaw = Math.PI; pitch = 0.02; private vel = V(); private bob = 0; private eyeH = 1.58;
  private keys = new Set<string>(); private look = new THREE.Vector2(); private drag = new THREE.Vector2(); private wheel = 0; private lean = 1; private rmb = false;
  rightHand = ''; leftHand = ''; private active = ''; wearing = false; flash = false; watchT = 0; crouch = false; private heldPos: Record<string, THREE.Vector3> = {}; arms!: Arms; body!: Body; phys = new Physics(); pad = new Pad(this); private pen = buildLaser(); private red = new THREE.SpotLight(0xff1c08, 0, 22, 0.42, 0.6, 1.3); private reach: { p: THREE.Vector3; t: number; pose: Pose } | null = null; private tip = 0; private knockT = 0; private tips: Record<string, number> = {};
  private homes: Record<string, Home> = {}; private ghosts: Record<string, THREE.Group> = {}; private ghost?: THREE.Group; private ghostMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private tweens: { g: THREE.Object3D; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion; t: number; len: number; snd?: () => void }[] = [];
  hover: Hover | null = null; private ray = new THREE.Raycaster(); private note = ''; private noteT = 0; private hintT = 0;
  /** Rooms light their own walls. This lights what you hold and your arms while you are inside. */
  private indoor = new THREE.PointLight(0xffd6a6, 0, 3.4, 1.4);
  headlamp: 0 | 1 | 2 = 0; private torch = new THREE.SpotLight(0xff2a12, 0, 24, 0.62, 0.75, 1.3); adapt = 0; private brightT = 0;
  laser = false; private beam!: THREE.Mesh; private beamDir = V(0, 1, 0);
  target: Target | null = null; goto: { a: number; d: number } | null = null; private startOff = { a: 0, d: 0 }; private slewV = new THREE.Vector2(); private shake = 0; private strainPh = 0;
  private camFrom = { p: V(), q: new THREE.Quaternion() }; private camT = 1; private fade = 0; private logT = 0; private env?: THREE.WebGLRenderTarget; private envT = 0; private pmrem = new THREE.PMREMGenerator(this.r);
  lesson: Lesson = LESSONS[0]; night = NIGHTS[0]; seeing = 1.1; private neighbourT = 210; private neighbourOn = 0; private owlT = 70;
  progress: Progress = { finderAligned: false, polarDone: false, logged: new Set(store.get<string[]>('log', [])), focused: false, lightsOut: false, lit: [], adapted: 0, lookedAt: '', usedPowers: 0, usedMask: false }; private powers = new Set<string>();
  settings = Object.assign({ help: 'guided' as 'guided' | 'hobbyist' | 'purist', sens: 1, volume: 0.7, quality: 'auto' as 'auto' | 'high' | 'medium' | 'low', constellations: false }, store.get('settings', {}));
  private scale = 1; private ft = 16; private ftN = 0; onPrompt: (html: string) => void = () => {}; onCorner: (html: string) => void = () => {}; onDot: (state: '' | 'on' | 'hot') => void = () => {}; onLogged: (t: Target) => void = () => {}; onChange: () => void = () => {}; onMenu: () => void = () => {};
  private chairs: { x: number; z: number; seat: number; yaw?: number; lie?: boolean }[] = [{ x: -7.7, z: 5.5, seat: 0.46 }, { x: -5.0, z: 5.0, seat: 0.46 }];

  // ---- loading --------------------------------------------------------------------------------
  async load(step: (t: string, f: number) => void) {
    this.r.autoClear = false; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.domElement.className = 'view'; document.body.prepend(this.r.domElement); this.resize(); addEventListener('resize', () => this.resize());
    const breathe = () => new Promise((r) => setTimeout(r, 20));
    step('Loading the stars', 0.1); await breathe(); const base = import.meta.env.BASE_URL + 'data/'; await this.sky.load(base, await loadSkyTextures(base)); this.sky.addTo(this.scene);
    step('Loading the yard', 0.45); await breathe(); this.yard.build(base); await Promise.all([loadTraced(base), this.sky.deep.loadMaps(base), modelsReady(), picturesReady()]); this.yard.poster(this.sky.names, this.sky.chart.geometry.attributes.position as THREE.BufferAttribute); this.crates(); this.scene.add(this.yard.group);
    step('Loading the telescopes', 0.75); await breathe(); this.house(); for (const p of PARTS) { this.models[p.id] = buildPart(p.id); this.models[p.id].group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.geometry as any).computeBoundsTree?.(); }); await (p.kind === 'scope' ? breathe() : 0); }
    this.rig = new Rig(this.models); this.rig.root.position.y = 0.035; this.scene.add(this.rig.root); this.body = await Body.load(base); this.arms = new Arms(this.body); this.scene.add(this.body.group); this.pen.visible = false; this.scene.add(this.pen, this.red, this.red.target, this.indoor); this.layout(); this.board(); this.sketch(); this.wall(); void this.gnome(); this.lights(); this.input(); this.setNight(this.night.id); this.refreshEnv();
    step('Almost ready', 0.95); await breathe(); await this.phys.load(this.yard.colliders.filter((c) => c.x0 < 900), this.yard.floors()); this.phys.onHit = (h) => this.landed(h); for (const p of PARTS) this.phys.shape(p.id, this.models[p.id].group); this.titleScene(); this.r.compile(this.scene, this.cam); step('', 1);
  }
  private crates() {
    const k = new Kit(), M = mats(); for (const [x, z, w, d] of [[7.25, -2.72, 0.95, 0.62], [8.45, -2.72, 0.8, 0.62]]) { const h = 0.44; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { k.add(M.ply, rbox(w, 0.095, 0.018, 0.002), x, 0.055 + i * 0.11, z + s * d / 2); k.add(M.ply, rbox(0.018, 0.095, d, 0.002), x + s * w / 2, 0.055 + i * 0.11, z); } for (let i = 0; i < 5; i++) k.add(M.ply, rbox(w + 0.02, 0.018, d / 5 - 0.008, 0.002), x, h, z - d / 2 + (i + 0.5) * d / 5); this.yard.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); }
    this.hardCase(k); this.yard.group.add(k.build());
  }
  /** One shared hard case. Every small part has a cutout in the foam with its name beside it. */
  private hardCase(k: Kit) {
    const M = mats(), X = TABLE.x - 0.13, Z = TABLE.z - 0.83, Y = TABLE.h, W = 0.56, L = 0.98, top = Y + 0.092; this.casePos.set(X, top, Z);
    k.add(M.plastic, rbox(W, 0.022, L, 0.012, 3), X, Y + 0.012, Z); for (const s of [-1, 1]) { k.add(M.plastic, rbox(W, 0.1, 0.024, 0.01, 3), X, Y + 0.052, Z + s * (L / 2 - 0.012)); k.add(M.plastic, rbox(0.024, 0.1, L, 0.01, 3), X + s * (W / 2 - 0.012), Y + 0.052, Z); for (let i = 0; i < 6; i++) k.add(M.plastic, rbox(0.008, 0.085, 0.03, 0.003), X + s * (W / 2 + 0.002), Y + 0.05, Z - 0.4 + i * 0.16); }
    for (const z of [-0.28, 0.28]) { k.add(M.black, rbox(0.012, 0.055, 0.07, 0.004), X - W / 2 - 0.008, Y + 0.075, Z + z); k.add(M.steel, cyl(0.004, 0.004, 0.06, 10), X - W / 2 - 0.012, Y + 0.1, Z + z, [Math.PI / 2, 0, 0]); } k.add(M.black, rbox(0.02, 0.022, 0.16, 0.006), X - W / 2 - 0.026, Y + 0.06, Z); for (const z of [-0.075, 0.075]) k.add(M.black, rbox(0.032, 0.022, 0.018, 0.005), X - W / 2 - 0.012, Y + 0.06, Z + z);
    k.at(X + W / 2 + 0.004, Y + 0.102, Z, [0, 0, -0.24], () => { k.add(M.plastic, rbox(0.022, W, L, 0.012, 3), 0.03, W / 2, 0); for (const s of [-1, 1]) { k.add(M.plastic, rbox(0.05, W, 0.022, 0.009, 3), 0.012, W / 2, s * (L / 2 - 0.011)); k.add(M.plastic, rbox(0.05, 0.022, L, 0.009, 3), 0.012, W / 2 + s * (W / 2 - 0.011), 0); } for (let i = 0; i < 5; i++) k.add(M.plastic, rbox(0.012, W * 0.8, 0.05, 0.005), 0.044, W / 2, -0.34 + i * 0.17); k.add(M.foam, box(0.022, W - 0.05, L - 0.05), 0.012, W / 2, 0); for (const z of [-0.3, 0.3]) k.add(M.steel, cyl(0.007, 0.007, 0.08, 12), 0.01, -0.004, z, [Math.PI / 2, 0, 0]); });
    // foam: u runs along the table, v from the front edge to the lid
    const IW = W - 0.05, IL = L - 0.05, D = 0.062, foam = new THREE.Shape([new THREE.Vector2(-IL / 2, -IW / 2), new THREE.Vector2(IL / 2, -IW / 2), new THREE.Vector2(IL / 2, IW / 2), new THREE.Vector2(-IL / 2, IW / 2)]), ink = (text: string, u: number, v: number) => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#d9dcd2'; x.font = '700 40px "B612"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 34, 250); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.018).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.position.set(X + v, top + 0.0008, Z + u); this.yard.group.add(m); };
    const slot = (id: string, u: number, v: number, a: number, b: number, sink: number, text: string, round: boolean, dy = 0) => {
      const h = new THREE.Path(); if (round) h.absarc(u, v, a, 0, Math.PI * 2); else { h.moveTo(u - a, v - b); h.lineTo(u + a, v - b); h.lineTo(u + a, v + b); h.lineTo(u - a, v + b); h.closePath(); } foam.holes.push(h);
      const mark = new THREE.Mesh(round ? new THREE.CylinderGeometry(a, a, 0.002, 36) : new THREE.BoxGeometry(b * 2, 0.002, a * 2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); mark.position.set(X + v, top, Z + u); mark.renderOrder = -5; this.yard.group.add(mark); this.slots[id] = mark;
      this.homes[id] = { pos: V(X + v, top - sink, Z + u + dy), rot: new THREE.Euler(0, round ? -Math.PI / 2 : id === 'diagonal' ? -Math.PI / 2 : 0, 0, 'YXZ') }; ink(text, u, v - (round ? a : b) - 0.013); };
    (['e40', 'e32', 'e20', 'e13', 'e9', 'e6'] as EyepieceId[]).forEach((e, i) => slot(e, -0.38 + [0, 0.115, 0.22, 0.33, 0.44, 0.55][i], -0.15, EYEPIECES[e].r + 0.004, 0, 0.022, `${EYEPIECES[e].f} mm`, true));
    slot('barlow', -0.385, -0.015, 0.0245, 0, 0.022, '2x Barlow', true); slot('moonFilter', -0.285, -0.015, 0.0185, 0, 0.006, 'Moon', true); slot('uhcFilter', -0.205, -0.015, 0.0185, 0, 0.006, 'Nebula', true); slot('diagonal', -0.075, -0.005, 0.03, 0.045, 0.024, 'Diagonal', false);
    slot('redDot', 0.12, -0.0, 0.066, 0.024, 0.052, 'Red dot', false); slot('bullseye', 0.335, -0.0, 0.092, 0.031, 0.052, 'Bullseye', false); slot('finder850', -0.13, 0.155, 0.16, 0.041, 0.052, '8x50 finder', false, 0.012);
    const f = new THREE.ExtrudeGeometry(foam, { depth: D, bevelEnabled: false, curveSegments: 28 }), p = f.attributes.position, uv = f.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.2, (p.getY(i) + p.getZ(i)) / 0.2); f.applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)).setPosition(X, top - D, Z)); const m = new THREE.Mesh(f, M.foam); m.castShadow = m.receiveShadow = true; this.yard.group.add(m);
    k.add(M.anod, box(W - 0.05, 0.003, L - 0.05), X, top - D + 0.001, Z);
  }
  private layout() {
    const T = TABLE, y = T.h, h = (id: string, x: number, yy: number, z: number, rx = 0, ry = 0, rz = 0) => { this.homes[id] = { pos: V(x, yy, z), rot: new THREE.Euler(rx, ry, rz, 'YXZ') }; }, face = Math.PI / 2;
    h('mask', T.x - 0.14, y + 0.004, T.z - 1.56, -Math.PI / 2);
    h('mak', T.x - 0.18, y, T.z + 0.02, 0, face); h('refractor', T.x, y, T.z + 0.25, 0, face); h('sct8', T.x - 0.12, y, T.z + 0.5, 0, face); h('newtonian', T.x, y, T.z + 0.83, 0, face); h('sct14', T.x, y, T.z + 1.3, 0, face);
    [['w5a', -1.15, 0.025], ['w5b', -0.98, 0.025], ['w10a', -0.75, 0.035], ['w10b', -0.53, 0.035], ['w10c', -0.31, 0.035]].forEach(([i, z, o]) => h(i as string, T.x - 0.14, 0.27 + (o as number), T.z + (z as number), 0, -face));
    const F = SHED.floor; h('altaz', 7.0, 0.45, -2.72, 0, 0.5); h('eq', 7.48, 0.45, -2.74, 0, 2.6); h('heavyEq', 8.45, 0.45, -2.74, 0, 2.6); h('tripod', 7.5, F, 1.12, 0, 0.4); h('heavyTripod', 8.5, F, 1.0, 0, 0.9); h('dobBase', 9.35, F, -2.62, 0, 0.4); h('dob', 9.6, F + SCOPES.dob.len / 2, 1.4, Math.PI / 2, 0.4);
    const w = SHED.x0 + 0.15, sz = SHED.door[1] + 0.86; h('flashlight', w, 1.151, sz - 0.12, 0, 0.12); h('compass', w, 1.131, sz + 0.1, 0, -Math.PI / 2); h('controller', w - 0.005, 1.144, sz + 0.34, 0, Math.PI / 2); h('headlamp', SHED.x0 + 0.085, 1.5, sz, -Math.PI / 2, Math.PI / 2);
    for (const p of PARTS) { const g = this.models[p.id].group; this.scene.add(g); this.putHome(p.id, true); }
  }
  putHome(id: string, now = false) { this.phys.remove(id); if (id === 'headlamp') { this.wearing = false; this.models[id].group.visible = true; if (this.headlamp) this.setHeadlamp(0); } if (id === 'flashlight') this.flash = false; const g = this.models[id].group, h = this.homes[id]; if (now) { this.scene.add(g); g.position.copy(h.pos); g.rotation.copy(h.rot); g.scale.setScalar(1); g.updateMatrixWorld(true); } else this.fly(g, this.scene, h.pos, new THREE.Quaternion().setFromEuler(h.rot), 0.5, () => { if (this.inFoam(id)) this.sound.foam(); else this.sound.putDown(PART[id].mass, 'wood'); }); if (PART[id].kind === 'head') { const n = this.models[id].extra; n.az.rotation.y = 0; n.ra.rotation.y = id === 'altaz' ? 0 : -Math.PI / 2; n.dec.rotation.x = 0; } if (PART[id].kind === 'scope') this.models[id].extra.cap.visible = true; if (id === 'dobBase') { this.models[id].extra.head.ra.rotation.y = 0; } }
  private fly(g: THREE.Object3D, parent: THREE.Object3D, p1: THREE.Vector3, q1: THREE.Quaternion, len = 0.4, snd?: () => void) { this.tweens = this.tweens.filter((t) => t.g !== g); parent.attach(g); this.tweens.push({ g, p0: g.position.clone(), q0: g.quaternion.clone(), p1: p1.clone(), q1: q1.clone(), t: 0, len, snd }); }
  /** A chalk-pencil sketch of the northern sky on black paper, from the real star positions, with Polaris ringed in white marker. */
  private sketch() {
    const W = 1100, H = 1400, t = document.createElement('canvas'); t.width = W; t.height = H; const c = t.getContext('2d')!, cx = 560, cy = 640, k = 13.2, turn = -150 * DEG; c.fillStyle = '#14161a'; c.fillRect(0, 0, W, H); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},${0.012 + (i % 7) * 0.004})`; c.fillRect((i * 7919) % W, (i * 104729) % H, 3 + i % 9, 1 + i % 3); }
    // looking north, right ascension runs anticlockwise round the pole
    const at = (x: number, y: number, z: number): [number, number, number] => { const p = Math.acos(clamp(z, -1, 1)) / DEG, a = Math.atan2(y, x) + turn; return [cx - Math.cos(a) * p * k, cy + Math.sin(a) * p * k, p]; }, star = (n: string) => { const s = this.sky.names.find((q) => q.name === n); return s ? at(s.dir.x, s.dir.y, s.dir.z) : null; };
    const L = this.sky.chart.geometry.attributes.position; c.lineCap = 'round'; c.strokeStyle = 'rgba(226,228,222,.42)'; c.lineWidth = 2.5; for (let i = 0; i < L.count; i += 2) { const a = at(L.getX(i), L.getY(i), L.getZ(i)), b = at(L.getX(i + 1), L.getY(i + 1), L.getZ(i + 1)); if (a[2] > 41 || b[2] > 41) continue; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    const S = this.sky.bright(4.3, 42); for (const [x, y, z, m] of S) { const [px, py] = at(x, y, z); c.fillStyle = '#f0efe6'; c.beginPath(); c.arc(px, py, Math.max(1.6, 8.5 - m * 1.75), 0, 7); c.fill(); }
    const say = (s: string, x: number, y: number, px = 50, col = '#e9e8df', al: CanvasTextAlign = 'center') => { c.fillStyle = col; c.textAlign = al; c.font = `400 ${px}px "Patrick Hand"`; c.fillText(s, x, y); }, P = star('Polaris')!, a = star('Dubhe'), b = star('Merak');
    if (a && b) { c.strokeStyle = 'rgba(255,255,255,.85)'; c.setLineDash([16, 14]); c.lineWidth = 4; const dx = P[0] - a[0], dy = P[1] - a[1], l = Math.hypot(dx, dy); c.beginPath(); c.moveTo(a[0] + dx / l * 16, a[1] + dy / l * 16); c.lineTo(P[0] - dx / l * 58, P[1] - dy / l * 58); c.stroke(); c.setLineDash([]); const hx = P[0] - dx / l * 54, hy = P[1] - dy / l * 54, g = Math.atan2(dy, dx); c.beginPath(); for (const s of [-1, 1]) { c.moveTo(hx, hy); c.lineTo(hx - Math.cos(g + s * 0.5) * 26, hy - Math.sin(g + s * 0.5) * 26); } c.stroke(); }
    c.strokeStyle = '#ffffff'; c.lineWidth = 9; c.beginPath(); for (let i = 0; i <= 44; i++) { const q = i / 40 * Math.PI * 2 - 0.6, r = 40 + i * 0.16 + Math.sin(q * 2) * 2; c[i ? 'lineTo' : 'moveTo'](P[0] + Math.cos(q) * r, P[1] + Math.sin(q) * r * 0.95); } c.stroke(); say('Polaris', P[0] + 62, P[1] + 4, 66, '#ffffff', 'left');
    const mid = (ns: string[]) => { const l = ns.map(star).filter(Boolean) as [number, number, number][]; return l.length ? [l.reduce((n, q) => n + q[0], 0) / l.length, l.reduce((n, q) => n + q[1], 0) / l.length] : null; }, dip = mid(['Dubhe', 'Merak', 'Alioth', 'Alkaid']), cas = mid(['Schedar', 'Caph']); if (dip) { say('Big', dip[0] - 95, dip[1] + 100); say('Dipper', dip[0] - 95, dip[1] + 150); } if (cas) say('Cassiopeia', cas[0], cas[1] - 84);
    { const l = star('Kochab'); if (l) say('Little Dipper', l[0] + (l[0] < P[0] ? -20 : 20), l[1] + 92); } say('North', W / 2, 96, 84);
    const m = new THREE.CanvasTexture(t); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 16; const p = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.84), new THREE.MeshStandardMaterial({ map: m, roughness: 0.92 })), g = new THREE.Group(); p.receiveShadow = true; g.add(p); const kit = new Kit(), M = mats(); for (const [x, y] of [[-0.31, 0.4], [0.31, 0.4], [-0.31, -0.4], [0.31, -0.4]]) kit.add(M.steel, new THREE.SphereGeometry(0.007, 12, 8).scale(1, 1, 0.6), x, y, 0.003); g.add(kit.build()); g.position.set(7.75, 1.62, SHED.z1 - 0.165); g.rotation.set(0, Math.PI, 0.012); this.yard.group.add(g);
  }
  /** By the shed door: a clock that counts down to the next part of the night, a warning sign, and a drawing of the view in the polar scope. */
  private wall() {
    const M = mats(), G = new THREE.Group(), k = new Kit(), x = SHED.x0 + 0.075, z = (SHED.door[0] + SHED.door[1]) / 2, face = (map: THREE.Texture, w: number, h: number, y: number, at: number, o: THREE.MeshStandardMaterialParameters = {}, tilt = 0) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.85, ...o })); p.position.set(x + 0.014, y, at); p.rotation.set(0, Math.PI / 2, tilt, 'YXZ'); p.receiveShadow = true; G.add(p); return p; };
    k.add(M.black, rbox(0.045, 0.17, 0.46, 0.008), x + 0.008, 2.345, z); const c = document.createElement('canvas'); c.width = 768; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const p = new THREE.Mesh(new THREE.PlaneGeometry(0.435, 0.145), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) })); p.position.set(x + 0.032, 2.345, z); p.rotation.y = Math.PI / 2; G.add(p);
    this.countdown = () => { const e = this.sky.eph, n = nextPhase(e.ms), g = c.getContext('2d')!, m = n ? Math.max(0, Math.ceil((n.ms - e.ms) / 60000)) : 0; g.fillStyle = '#0a0303'; g.fillRect(0, 0, 768, 256); g.textAlign = 'center'; g.fillStyle = '#ff3a1c'; g.shadowColor = '#ff2a10'; g.shadowBlur = 14; g.font = '700 132px "B612 Mono"'; g.fillText(n ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '-:--', 384, 128); g.font = '700 58px "B612 Mono"'; g.fillText(n ? n.name : '', 384, 220, 720); g.shadowBlur = 0; t.needsUpdate = true; };
    const sign = canvasTex(512, 640, (g) => { g.fillStyle = '#151313'; g.fillRect(0, 0, 512, 640); g.fillStyle = '#c62a17'; g.fillRect(26, 26, 460, 588); g.fillStyle = '#151313'; g.textAlign = 'center'; g.font = '700 118px "B612"'; g.fillText('RED', 256, 176); g.fillText('LIGHTS', 256, 300, 430); g.fillText('ONLY', 256, 424); g.beginPath(); g.ellipse(256, 526, 96, 46, 0, 0, 7); g.fill(); g.fillStyle = '#c62a17'; g.beginPath(); g.arc(256, 526, 32, 0, 7); g.fill(); g.fillStyle = '#151313'; g.beginPath(); g.arc(256, 526, 15, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,220,.05)'; for (let i = 0; i < 500; i++) g.fillRect((i * 7919) % 512, (i * 104729) % 640, 2 + i % 14, 1 + i % 2); });
    face(sign, 0.4, 0.5, 1.62, -2.1, { color: 0x8c8c8c }, 0.02);
    const card = canvasTex(512, 512, (g) => { g.fillStyle = '#e6e1d2'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#26303a'; g.lineWidth = 5; g.beginPath(); g.arc(256, 256, 206, 0, 7); g.stroke(); g.lineWidth = 2.5; g.beginPath(); g.moveTo(50, 258); g.lineTo(462, 254); g.moveTo(254, 50); g.lineTo(258, 462); g.stroke(); g.beginPath(); g.arc(256, 256, 84, 0, 7); g.stroke(); const a = -0.9, X = 256 + Math.cos(a) * 84, Y = 256 + Math.sin(a) * 84; g.fillStyle = '#e6e1d2'; g.beginPath(); g.arc(X, Y, 23, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#b3301a'; g.stroke(); g.fillStyle = '#b3301a'; g.beginPath(); for (let i = 0; i < 10; i++) { const q = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? 5 : 13; g[i ? 'lineTo' : 'moveTo'](X + Math.cos(q) * d, Y + Math.sin(q) * d); } g.fill(); g.lineWidth = 5; g.beginPath(); g.moveTo(X + 92, Y - 62); g.quadraticCurveTo(X + 66, Y - 48, X + 36, Y - 18); g.moveTo(X + 54, Y - 20); g.lineTo(X + 34, Y - 16); g.lineTo(X + 36, Y - 38); g.stroke(); });
    face(card, 0.3, 0.3, 1.66, -2.68, { color: 0x9a9a9a }, -0.03); for (const [y, at] of [[1.86, -2.1], [1.795, -2.68]]) k.add(M.steel, new THREE.SphereGeometry(0.008, 12, 8), x + 0.02, y, at); G.add(k.build()); this.yard.group.add(G);
  }
  private countdown = () => {};
  /** A garden gnome. It is never seen moving. */
  private async gnome() {
    const g = (await model('props/garden_gnome.glb')).clone(true); g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; (m.material as THREE.Material).onBeforeCompile = (s) => { traced(s); }; }); g.scale.setScalar(0.62); this.yard.group.add(g); const at = [[4.95, -5.9], [-8.6, -5.4], [11.75, 2.5], [-9.3, 6.9], [3.6, 9.6], [-6.7, -6.1]], dir = V(); let n = 0, wait = 60; const put = () => { const [x, z] = at[n]; g.position.set(x, 0, z); g.rotation.y = Math.atan2(this.pos.x - x, this.pos.z - z); g.updateMatrixWorld(true); }; put();
    this.gnomeTick = (dt) => { if ((wait -= dt) > 0) return; const far = (x: number, z: number) => Math.hypot(this.pos.x - x, this.pos.z - z), hidden = (x: number, z: number) => far(x, z) > 5 && dir.set(x - this.cam.position.x, 0, z - this.cam.position.z).normalize().dot(this.cam.getWorldDirection(V()).setY(0).normalize()) < 0.1; if (!hidden(at[n][0], at[n][1])) return; const free = at.map((_, i) => i).filter((i) => i !== n && hidden(at[i][0], at[i][1])); if (!free.length) return; n = free[Math.floor(Math.random() * free.length)]; put(); wait = 90 + Math.random() * 120; this.yard.touchShadows(true); };
  }
  private gnomeTick: (dt: number) => void = () => {};
  /** Gear notes on the shed wall: what each telescope weighs and needs. The figures come from the gear itself. */
  private board() {
    const R = this.rig, rows: string[][] = []; for (const [s, h, stand] of [['dob', '', 'its own base'], ['refractor', 'altaz', 'alt-az head'], ['mak', 'altaz', 'alt-az head'], ['newtonian', 'eq', 'equatorial mount'], ['sct8', 'eq', 'equatorial mount'], ['sct14', 'heavyEq', 'heavy equatorial']] as [ScopeId, string, string][]) { this.quickSetup(s, h, false); rows.push([SCOPES[s].name, `${SCOPES[s].mass} kg`, stand, R.weights.length ? R.weights.map((w) => `${PART[w].mass}`).join(' + ') + ' kg' : 'none', SCOPES[s].diagonal ? 'yes' : 'no', `${Math.round(SCOPES[s].focal / 32)}x`]); this.clearRig(); }
    const t = document.createElement('canvas'); t.width = 1536; t.height = 1024; const c = t.getContext('2d')!; c.fillStyle = '#eceee8'; c.fillRect(0, 0, 1536, 1024); c.fillStyle = 'rgba(70,90,110,.05)'; for (let i = 0; i < 26; i++) c.fillRect((i * 397) % 1400, (i * 211) % 960, 220, 26); const blue = '#1b3a5c', red = '#a8281a', w = (s: string, x: number, y: number, px = 47, col = blue, max = 1440) => { c.fillStyle = col; c.font = `400 ${px}px "Patrick Hand"`; c.fillText(s, x, y, max); };
    const X = [50, 318, 470, 800, 1070, 1270]; w('Gear notes', 50, 88, 80, red); ['Telescope', 'Weighs', 'Goes on', 'Counterweights', 'Diagonal', 'Power, 32 mm'].forEach((h, i) => w(h, X[i], 160, 38, red, (X[i + 1] ?? 1500) - X[i] - 16)); c.strokeStyle = blue; c.lineWidth = 3; c.beginPath(); c.moveTo(48, 180); c.lineTo(1480, 184); c.stroke(); rows.forEach((r, i) => r.forEach((s, k) => w(s, X[k], 234 + i * 62, 45, blue, (X[k + 1] ?? 1500) - X[k] - 16)));
    c.save(); c.translate(1090, 84); c.rotate(-0.02); w(`Latitude here: ${Math.round(SITE.lat)}°`, 0, 0, 62, blue, 380); c.strokeStyle = red; c.lineWidth = 5; c.beginPath(); c.ellipse(186, -20, 222, 48, -0.02, 0.2, 6.6); c.stroke(); c.restore(); c.strokeStyle = blue; c.lineWidth = 3;
    c.beginPath(); c.moveTo(48, 584); c.lineTo(1480, 580); c.stroke(); [`Most each mount can carry: alt-az ${HEADS.altaz.payload} kg, equatorial ${HEADS.eq.payload} kg, heavy ${HEADS.heavyEq.payload} kg`, 'A weight pulls harder further down the bar', 'Smaller number on the eyepiece = more magnification', 'The 2x Barlow doubles the power of any eyepiece except the 40 mm', 'The 40 mm is too wide for the Burrow 127 and the Barlow', 'Filters screw into the bottom of an eyepiece', 'Hand controller: equatorial mounts only'].forEach((s, i) => { c.fillStyle = red; c.beginPath(); c.arc(62, 632 + i * 57, 6, 0, 7); c.fill(); w(s, 88, 646 + i * 57, 46); });
    const m = new THREE.CanvasTexture(t); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 16; const k = new Kit(), M = mats(), x = 7.75, y = 1.62, z = SHED.z0 + 0.17; k.add(M.steel, rbox(1.44, 0.98, 0.022, 0.006), x, y, z); k.add(M.steel, rbox(0.7, 0.014, 0.06, 0.004), x, y - 0.5, z + 0.03); for (const [i, q] of [M.anod, M.anodBlue, M.black].entries()) k.add(q, cyl(0.007, 0.007, 0.11, 12), x - 0.2 + i * 0.15, y - 0.486, z + 0.035, [0, 0.2 * i, Math.PI / 2]); this.yard.group.add(k.build());
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.934), new THREE.MeshStandardMaterial({ map: m, roughness: 0.35 })); p.position.set(x, y, z + 0.013); p.receiveShadow = true; this.yard.group.add(p);
  }
  private lights() {
    this.torch.target.position.set(0, 0, -1); const h = new THREE.Group(); h.add(this.torch, this.torch.target); this.torch.position.set(0.03, 0.11, 0.05); this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.02; this.torch.shadow.camera.near = 0.25; this.torch.shadow.autoUpdate = false; this.cam.add(h); this.scene.add(this.cam); this.cam.layers.enable(STAR_LAYER); this.cam.layers.enable(CHART_LAYER);
    const g = new THREE.CylinderGeometry(0.3, 0.0004, 1600, 8, 1, true).translate(0, 800, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying float t; void main(){ t=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'varying float t; void main(){ float a=t*1600.0; gl_FragColor=vec4(vec3(0.12,1.0,0.28)*(0.5*exp(-a/9.0)+0.24),1.0); }' });
    this.beam = new THREE.Mesh(g, m); this.beam.renderOrder = 12; this.beam.frustumCulled = false; this.beam.visible = false; this.scene.add(this.beam);
  }
  private refreshEnv() { /* capture without the old reflections, or they would feed back into the new ones */ this.noEnv ??= this.pmrem.fromScene(new THREE.Scene()); this.scene.environment = this.noEnv.texture; const was = this.rig.root.visible; this.rig.root.visible = false; const v = this.nakedView(); this.sky.prepare(Object.assign(new THREE.Object3D(), { matrixWorld: new THREE.Matrix4().makeTranslation(0, 1.4, 0) }) as unknown as THREE.Camera, v, 256, 256); const t = this.pmrem.fromScene(this.scene, 0.015, 0.1, 1500, { position: V(1.2, 1.4, 0) } as any); this.env?.dispose(); this.env = t; this.scene.environment = t.texture; this.envAt = seen(this.sky.light.total); this.scene.environmentIntensity = 0.95; this.rig.root.visible = was; this.envT = 0; }
  private envAt = 1; private noEnv?: THREE.WebGLRenderTarget;

  // ---- input ----------------------------------------------------------------------------------
  private input() {
    const el = this.r.domElement; addEventListener('keydown', (e) => { if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); if (!this.paused && this.mode !== 'title') this.press(e.code); }); addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.rmb = false; });
    addEventListener('mousemove', (e) => { if (this.paused || document.pointerLockElement !== el) return; const k = 0.00125 * this.settings.sens * (this.cam.fov / 62), sz = Math.hypot(e.movementX, e.movementY), now = performance.now(), big = Math.max(120, this.mouseAvg * 7);
      // Browsers sometimes report one huge movement that never happened, most often just after they capture the mouse
      if (now - this.lockAt < 120 || sz > big) { if (sz > big) this.mouseAvg += 14; return; } this.mouseAvg += (sz - this.mouseAvg) * 0.2; if (this.mode === 'eyepiece' || this.mode === 'finder') { if (e.buttons & 1) { this.drag.x += e.movementX; this.drag.y += e.movementY; } return; } this.look.x += e.movementX * k; this.look.y += e.movementY * k; });
    el.addEventListener('mousedown', (e) => { if (this.paused || this.mode === 'title') return; if (document.pointerLockElement !== el) { this.lock(); return; } if (e.button === 2) this.rmb = true; if (e.button === 0 && !['eyepiece', 'finder'].includes(this.mode)) this.press('KeyE'); }); addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; }); addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('wheel', (e) => { if (!this.paused) this.wheel += clamp(e.deltaMode ? e.deltaY / 3 : e.deltaY / 100, -3, 3); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.lockAt = performance.now(); this.mouseAvg = 0; this.look.set(0, 0); if (document.pointerLockElement !== el && !this.paused && this.mode !== 'title') this.onMenu(); });
  }
  private lockAt = 0; private mouseAvg = 0;
  lock() { try { const p = this.r.domElement.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* not allowed yet */ } }
  /** What you have hold of while balancing: one weight, or the telescope. */
  private slideSel = ''; private slideStop = false;
  private get sliders() { const R = this.rig; return [...R.weights, ...(R.scope ? [R.scope as string] : [])]; }
  private press(c: string) {
    const v = this.mode; if (v === 'balance' && ['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(c)) { const l = this.sliders, up = c === 'KeyW' || c === 'ArrowUp'; if (l.length > 1) { this.slideSel = l[(l.indexOf(this.slideSel) + (up ? 1 : -1) + l.length) % l.length]; this.sound.click(); } return; }
    if (v === 'pad') { if (c === 'KeyX' || c === 'KeyG') return this.leave(); this.pad.key(c); return; }
    if (c === 'KeyL') return this.wearing ? this.setHeadlamp(((this.headlamp + 1) % 3) as 0 | 1 | 2) : undefined;
    if (c === 'KeyV') return this.checkWatch(); if (c === 'KeyQ' && v === 'walk') return this.drop(); if (c === 'KeyC' && v === 'walk') { this.crouch = !this.crouch; return; }
    if (c === 'KeyF' && v === 'walk') { if (this.leftHand !== 'flashlight' && this.rightHand !== 'flashlight') return; this.flash = !this.flash; this.sound.lampClick(); return; }
    if (c === 'KeyT') { if (!this.laser && v === 'walk' && this.rightHand && this.leftHand) return this.say('You need a free hand'); this.laser = !this.laser; this.sound.lampClick(); return; }
    if (c === 'KeyN') { this.settings.constellations = !this.settings.constellations; this.saveSettings(); return; }
    if (c === 'KeyG' && ['walk', 'eyepiece', 'finder'].includes(v)) return this.usePad();
    if ((v === 'eyepiece' || v === 'finder') && c === 'KeyF') { if (v === 'eyepiece' && this.rig.finder) return this.enter('finder'); if (v === 'finder' && this.rig.ready) return this.enter('eyepiece'); return this.say(v === 'eyepiece' ? 'There is no finder on the telescope' : 'There is no eyepiece in the telescope'); }
    if (v !== 'walk') { if (c === 'KeyE' || c === 'Space') this.leave(); return; }
    const h = this.hover, a = h?.acts.find((x) => x.key === c.replace('Key', '')); if (a) { if (h!.at) this.reach = { p: h!.at.clone(), t: 0.42, pose: h!.pose ?? 'point' }; a.run(); }
  }
  say(t: string, sec = 3.5) { if (!t) return; this.note = t; this.noteT = this.noteLen = sec; }
  private noteLen = 0; private sig = ''; private slots: Record<string, THREE.Object3D> = {}; private casePos = V();
  setHeadlamp(m: 0 | 1 | 2) { this.headlamp = m; this.sound.lampClick(); this.torch.color.set(m === 2 ? 0xf3f6ff : 0xff1c08); this.onChange(); }

  // ---- rig actions ----------------------------------------------------------------------------
  /** The last thing you picked up and still have. */
  get held() { return this.active; }
  get carried() { return [...new Set([this.active, this.rightHand, this.leftHand])].filter(Boolean); }
  private release(id: string) { if (this.rightHand === id) this.rightHand = ''; if (this.leftHand === id) this.leftHand = ''; if (id === 'flashlight') this.flash = false; delete this.heldPos[id]; this.active = this.rightHand || this.leftHand; }
  /** Why you cannot pick this up right now, or nothing if you can. */
  private noRoom(id: string) { const c = this.carried; if (id === 'headlamp' || !c.length) return ''; const the = (i: string) => PART[i].name; if (twoHanded(id)) return `You need both hands for the ${the(id)}`; if (twoHanded(c[0])) return 'Your hands are full'; return c.length > 1 ? 'Your hands are full' : ''; }
  pick(id: string) {
    const no = this.noRoom(id); if (no) return this.say(no); const g = this.models[id].group; this.phys.remove(id); this.tweens = this.tweens.filter((t) => t.g !== g); this.hover = null; const [kd, was] = [PART[id].kind, this.justOff]; this.justOff = ''; if (was === id && kd !== 'tool') this.sound.detach(kd as GearKind, PART[id].mass); else if (id !== 'headlamp') this.sound.pickUp(PART[id].mass);
    if (id === 'headlamp') { this.sound.strap(); this.wearing = true; g.visible = false; this.tips.L = 12; this.say(''); this.onChange(); return; }
    if (twoHanded(id)) this.rightHand = this.leftHand = id; else if (this.rightHand) this.leftHand = id; else this.rightHand = id; this.active = id; this.watchT = 0; if (this.laser && this.rightHand && this.leftHand) this.laser = false; if (id === 'flashlight') { this.tips.F = 12; this.flash = true; } this.tips.Q = 10;
    this.heldPos[id] = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld); this.scene.attach(g); this.onChange();
  }
  /** Puts what you hold on the ground in front of you. Heavy things you lower; small things you let go of. */
  drop() {
    const id = this.active; if (!id) return this.say('Your hands are empty'); const g = this.models[id].group, big = twoHanded(id) || PART[id].mass > 1.5, eye = this.cam.position.clone(), s = this.box(id), c = V(); this.release(id); s.getCenter(c).applyMatrix4(g.matrixWorld);
    const out = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); if (big) c.copy(this.pos).addScaledVector(out, 0.75).setY(eye.y - 0.3); const to = this.phys.reach(eye, c); this.onChange(); this.tweens = this.tweens.filter((t) => t.g !== g);
    if (!big) { g.position.add(to.sub(V().copy(s.getCenter(V())).applyMatrix4(g.matrixWorld))); g.updateMatrixWorld(true); this.phys.add(id, g, PART[id].mass, V(this.vel.x, 0.3, this.vel.z).addScaledVector(out, 0.5), V(1, 0.5, 0.7)); return; }
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.yaw), h = to.clone(), local = s.getCenter(V()).applyQuaternion(q), low = s.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)).min.y; h.y = this.phys.under(to) - low + 0.03; h.x -= local.x; h.z -= local.z; this.fly(g, this.scene, h, q, 0.45, () => { this.phys.add(id, g, PART[id].mass); });
  }
  private box(id: string) { const p = this.phys.shape(id, this.models[id].group), b = new THREE.Box3(); for (let i = 0; i < p.length; i += 3) b.expandByPoint(V(p[i], p[i + 1], p[i + 2])); return b; }
  checkWatch() { if (this.watchT > 0) { this.watchT = 0; return; } if (this.leftHand) return this.say(twoHanded(this.leftHand) ? 'Your hands are full' : 'Your watch hand is full'); this.watchT = 6; this.sound.sleeve(); }
  /** Puts everything that is not on the telescope back in the shed. */
  tidy() { for (const id of this.carried) { this.release(id); this.putHome(id, true); } for (const id of [...this.phys.loose.keys()]) if (id !== 'rig') this.putHome(id, true); for (const [e, f] of Object.entries(this.rig.filterOf)) if (e !== this.rig.eyepiece) { this.rig.detach(f); this.putHome(f, true); } this.onChange(); }
  private place(id: string, at = 0) {
    const f = this.rig.fit(id); if (!f.ok) { this.say(f.why!); return; } this.standUp();
    const c = R_at(this.rig.socket(id)), k = PART[id].kind; if (k === 'weight') c.copy(this.barPoint(at)); const out = V(this.pos.x - c.x, 0, this.pos.z - c.z); if (out.lengthSq() < 1e-4) out.set(0, 0, 1); out.normalize();
    const p = V(c.x, 0, c.z).addScaledVector(out, k === 'base' ? 1.0 : k === 'scope' || k === 'head' ? 0.82 : k === 'weight' ? 0.6 : 0.55), l = Math.hypot(p.x, p.z); if (k !== 'base' && l < 0.8) p.multiplyScalar(0.8 / (l || 1)); this.walkTo(p, c, () => this.startFit(id, at), c.y < 0.75 && k !== 'base');
  }
  private barPoint(y: number) { return V(0, y, 0).applyMatrix4(this.rig.nodes!.bar!.matrixWorld); }
  /** A part on its way from your hands to its place, or back. Your hands stay on it all the way. */
  private fitting: { id: string; off: boolean; t: number; at: number; slide: number; p0: THREE.Vector3; q0: THREE.Quaternion; rel: Record<string, { m: THREE.Matrix4; pose: Pose }>; stop?: THREE.Object3D; sounded?: boolean } | null = null;
  /** Which way a part comes off its socket, in the socket's own axes, in metres. */
  private lift(id: string, at: number) { const k = PART[id].kind; if (k === 'weight') return V(0, this.rig.nodes!.stop!.userData.y + 0.075 - at, 0); return k === 'eyepiece' || k === 'barlow' ? V(0, 0.085, 0) : k === 'diagonal' ? V(0, 0, 0.09) : k === 'finder' ? V(0, 0.035, 0.09) : k === 'mask' ? V(0, 0, -0.12) : k === 'control' ? V(0, 0, 0.1) : V(0, id === 'dob' ? 0.45 : k === 'base' ? 0.1 : 0.16, 0); }
  private seat(id: string, at: number, slide: number, part: number) { const l = this.lift(id, at).multiplyScalar(part), p = PART[id].kind === 'weight' ? V(0, at, 0) : id === 'controller' ? PAD_REST.p.clone() : PART[id].kind === 'scope' ? V(0, 0, -slide) : V(); const s = this.rig.socket(id); s.updateWorldMatrix(true, false); return new THREE.Matrix4().multiplyMatrices(s.matrixWorld, new THREE.Matrix4().compose(p.add(l), id === 'controller' ? PAD_REST.q : new THREE.Quaternion(), V(1, 1, 1))); }
  private hold(id: string) { const g = this.models[id].group, inv = g.matrixWorld.clone().invert(), rel: Record<string, { m: THREE.Matrix4; pose: Pose }> = {}; for (const s of ['left', 'right']) { const G = this.grips[s]; if (G && (s === 'left' ? this.leftHand : this.rightHand) === id) rel[s] = { m: inv.clone().multiply(new THREE.Matrix4().compose(G.p, G.q, V(1, 1, 1))), pose: G.pose }; } return rel; }
  private startFit(id: string, at: number) {
    const f = this.rig.fit(id), g = this.models[id].group; if (!f.ok || !this.carried.includes(id)) return this.say(f.why ?? ''); g.updateMatrixWorld(true); const slide = PART[id].kind === 'scope' && id !== 'dob' ? (Math.random() < 0.5 ? -1 : 1) * (0.035 + Math.random() * 0.025) : 0;
    this.fitting = { id, off: false, t: 0, at, slide, p0: g.position.clone(), q0: g.quaternion.clone(), rel: this.hold(id), stop: PART[id].kind === 'weight' ? this.rig.nodes!.stop : undefined };
  }
  private stepFit(dt: number) {
    const F = this.fitting!, id = F.id, g = this.models[id].group, W = !!F.stop, reach = W ? 0.75 : 0.5, run = W ? Math.max(0.35, this.lift(id, F.at).y / 0.42) : PART[id].mass > 3 ? 0.6 : 0.34, end = W ? 0.55 : 0.12; F.t += dt; this.vel.multiplyScalar(0.8); const ease = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c); };
    const u = F.off ? 1 - ease((F.t - (W ? 0.45 : 0)) / run) : ease((F.t - reach) / run), near = F.off ? 1 : ease(F.t / reach), m = this.seat(id, F.at, F.slide, 1 - u), p = V(), q = new THREE.Quaternion(); m.decompose(p, q, V()); g.position.lerpVectors(F.p0, p, near); g.quaternion.slerpQuaternions(F.q0, q, near); g.scale.setScalar(1); g.updateMatrixWorld(true);
    if (F.stop) { const s = F.stop, y0 = s.userData.y as number, a = F.off ? ease(F.t / 0.4) : ease(F.t / 0.55), b = ease((F.t - reach - run - (F.off ? -0.3 : 0.05)) / 0.42), o = clamp(a - b); s.position.set(0, y0 + 0.03 * Math.min(1, o * 2.5) + 0.05 * o, 0).add(this.beside(s).multiplyScalar(ease(o * 1.6 - 0.6) * 0.13)); s.rotation.y = o * 14; }
    const c = PART[id].kind === 'base' ? null : p, l = c?.clone().sub(this.cam.position); if (l) { const wy = Math.atan2(-l.x, -l.z), wp = Math.atan2(l.y, Math.hypot(l.x, l.z)); let dy = wy - this.yaw; dy -= Math.PI * 2 * Math.round(dy / (Math.PI * 2)); const e = 1 - Math.exp(-dt * 3); this.yaw += clamp(dy, -0.5, 0.5) * e; this.pitch += clamp(wp - this.pitch, -0.5, 0.5) * e; }
    if (!F.off && !F.sounded && F.t >= reach + run) { F.sounded = true; this.sound.attach(PART[id].kind as GearKind, PART[id].mass); } if (F.t < reach + run + end || (F.off && F.t < run + 0.5)) return;
    if (F.stop) { F.stop.position.set(0, F.stop.userData.y, 0); F.stop.rotation.set(0, 0, 0); } this.fitting = null; if (F.off) { this.heldPos[id] = g.position.clone(); return; } this.fix(id, F.at, F.slide); this.standUp();
  }
  /** Towards your left hand, in the axes of the counterweight bar. */
  private beside(s: THREE.Object3D) { return V(-0.8, -0.25, 0.5).applyQuaternion(this.cam.quaternion).applyQuaternion(s.parent!.getWorldQuaternion(new THREE.Quaternion()).invert()).setY(0).normalize(); }
  private fix(id: string, at: number, slide: number) {
    const R = this.rig; this.release(id); R.attach(id); if (PART[id].kind === 'weight') { R.weightAt[id] = at; R.slideWeight(id, 0); } if (PART[id].kind === 'scope') R.slide = slide; R.pose();
    if (PART[id].kind === 'scope' && R.screwed < 4) { if (R.screwed < 2) this.looseT = 0.55; else this.slipLoose(0.9); this.say('The mount moved. Its hand screws are loose', 4); }
    if (PART[id].kind === 'mask') this.progress.usedMask = true; if (PART[id].kind === 'eyepiece') { this.powers.add(id); this.progress.usedPowers = this.powers.size; } if (PART[id].kind === 'finder') this.progress.finderAligned = R.finderTrue; if (PART[id].kind === 'head' || PART[id].kind === 'base') { this.progress.polarDone = false; this.pad.reset(); }
    this.onChange();
  }
  private justOff = ''; private inFoam(id: string) { return ['eyepiece', 'diagonal', 'barlow', 'filter', 'finder'].includes(PART[id].kind); }
  /** What is underfoot, for the sound of a step or something landing. */
  private surface(x = this.pos.x, z = this.pos.z): Surface { const Y = this.yard, room = Y.house.roomAt(x, z); if (room) return room === 'bath' ? 'tile' : room === 'living' && ((Math.abs(x + 5.6) < 1.45 && Math.abs(z + 12.1) < 0.95) || (Math.abs(x + 1) < 0.6 && Math.abs(z + 10.72) < 0.3)) ? 'rug' : 'wood'; if (Y.inShed(x, z)) return 'concrete'; const h = Y.ground(x, z); return h > 0.1 ? 'wood' : h > 0.02 ? 'stone' : 'grass'; }
  private takeOff(id: string) {
    const b = this.rig.blocker(id); if (!b.ok) return this.say(b.why!); const no = this.noRoom(id); if (no) return this.say(no); const c = R_at(this.models[id].group), out = V(this.pos.x - c.x, 0, this.pos.z - c.z), l = out.length() || 1, want = PART[id].kind === 'base' ? 1 : PART[id].mass > 3 ? 0.8 : 0.62, p = V(c.x, 0, c.z).addScaledVector(out, Math.min(1, want / l)); if (Math.hypot(p.x, p.z) < 0.8) p.multiplyScalar(0.8 / (Math.hypot(p.x, p.z) || 1));
    this.walkTo(p, c, () => { const R = this.rig, at = R.weightAt[id] ?? 0, slide = R.slide; this.lift0(id); if (!this.carried.includes(id)) return; const g = this.models[id].group; this.carry(id, 0); const rel = this.hold(id); this.fitting = { id, off: true, t: 0, at, slide, p0: g.position.clone(), q0: g.quaternion.clone(), rel, stop: PART[id].kind === 'weight' ? R.nodes!.stop : undefined }; });
  }
  private lift0(id: string) { const no = this.noRoom(id); if (no) return this.say(no); if (['head', 'scope', 'control'].includes(PART[id].kind)) this.pad.reset(); this.rig.detach(id); this.goto = null; if (PART[id].kind === 'eyepiece') this.shake = 1; this.justOff = id; this.pick(id); this.onChange(); }
  /** G: pick the controller up, or tell it the star is centred. */
  usePad() {
    const R = this.rig, P = this.pad; if (!R.equatorial) { if (this.mode === 'walk' && !R.head) return; return this.say('The hand controller only works with an equatorial mount'); } if (!R.controller) return this.say('The hand controller is not plugged in'); if (this.mode === 'walk' && Math.hypot(this.pos.x, this.pos.z) > 2.4) return this.say('The hand controller hangs on the mount'); if (!R.scope) return this.say('Put a telescope on the mount first'); if (R.slipping) return this.say('Balance the mount first'); if (this.settings.help === 'purist') return this.say('The hand controller is off in expert mode');
    const off = P.waiting && P.star && R.pointing() ? R.pointing()!.dir.angleTo(P.star.dir()) / DEG : 0; if (this.mode === 'finder' && P.waiting && off < 5) return this.say('Check it in the eyepiece');
    if (this.mode === 'eyepiece' && P.waiting && off < Math.max(3, R.field * 1.5)) { if (off > Math.max(0.05, R.field * 0.2)) return this.say(`${P.star!.name} is not in the middle yet`); P.aligned = true; P.waiting = false; P.sel = 0; this.sound.logged(); this.say('The mount knows where it is'); this.onChange(); return; }
    if (this.carried.length) return this.say('You need both hands'); this.noteT = 0; this.enter('pad');
  }
  sendTo(t: Goal) {
    const R = this.rig, s = R.solve(t.dir(), true); if (!s) return this.say('The mount cannot reach that'); if (R.slipping) return this.say('Balance the mount first'); if (t.target) this.target = t.target;
    this.startOff = this.pad.aligned ? { a: 0, d: 0 } : { a: (0.35 + Math.random() * 0.4) * (Math.random() < 0.5 ? -1 : 1) * DEG, d: (0.3 + Math.random() * 0.3) * (Math.random() < 0.5 ? -1 : 1) * DEG }; this.pad.goal = t; this.goto = { a: s.a + this.startOff.a, d: s.d + this.startOff.d }; this.onChange();
  }
  targetEq(t: Target) { return t.body ? this.sky.eph.bodies.get(t.body)!.dir : vec(t.ra, t.dec); }
  targetDir(t: Target) { return this.sky.eph.toWorld(this.targetEq(t)); }

  // ---- modes ----------------------------------------------------------------------------------
  /** Why your hands are too full for this, or nothing. You can look through something with a small thing in each hand, but not turn or slide anything. */
  private handsFull(m: Mode) { const c = this.carried; if (!c.length) return ''; const big = c.find((i) => twoHanded(i)); if (big) return 'Your hands are full'; return c.length > 1 && ['level', 'balance', 'grab', 'aim', 'tilt'].includes(m) ? 'You need a free hand' : ''; }
  /** Walks you to where you would stand for a job, turned to face it, then starts it. Any movement key stops you. */
  private go: { p: THREE.Vector3; look: THREE.Vector3; then: () => void; t: number; far: number; still: number } | null = null; private ducked = false;
  private walkTo(p: THREE.Vector3, look: THREE.Vector3, then: () => void, duck = false) { if (duck && !this.crouch) { this.crouch = this.ducked = true; } this.hover = null; this.go = { p: p.clone().setY(0), look: look.clone(), then, t: 0, far: 1e9, still: 0 }; }
  get siteLat() { return SITE.lat; }
  get moving() { return !!this.go || !!this.fitting || !!this.screw; }
  // ---- the four hand screws under the mount ------------------------------------------------------
  private screw: { i: number; to: number; t: number; tick: number } | null = null; private looseT = 0;
  private screwAt(i: number) { return this.rig.nodes!.screws[i].getWorldPosition(V()); }
  private useScrew(i: number) { const full = this.carried.length > 1 || this.carried.some((c) => twoHanded(c)); if (full) return this.say('You need a free hand'); const at = this.screwAt(i), out = V(at.x, 0, at.z).normalize(), p = out.multiplyScalar(0.72); this.walkTo(p, at, () => { this.screw = { i, to: this.rig.screws[i] >= 1 ? 0 : 1, t: 0, tick: 0 }; }); }
  private stepScrew(dt: number) {
    const S = this.screw!, R = this.rig; if (!R.nodes || !R.head) { this.screw = null; return; } S.t += dt / 1.5; const u = Math.min(1, S.t), n = Math.floor(u * 8); if (n > S.tick) { S.tick = n; this.sound.click(); } R.screws[S.i] = S.to ? u : 1 - u; R.pose(); this.vel.multiplyScalar(0.8); if (u < 1) return;
    this.screw = null; this.sound.clunk(S.to ? 2 : 1); if (R.equatorial && this.progress.polarDone) { this.slipLoose(0.4); this.say('That moved the mount a little'); } this.standUp(); this.onChange();
  }
  /** A mount that is not screwed down moves when you touch it. */
  private slipLoose(deg: number) { const R = this.rig, r = () => (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6) * deg * DEG; if (R.equatorial) { R.polarAz += r(); R.polarAlt += r() * 0.4; this.progress.polarDone = false; this.pad.reset(); } R.pose(); this.shake = 1; }
  private stepGo(dt: number) {
    const g = this.go!, P = this.pos, R = this.rig, d = V(g.p.x - P.x, 0, g.p.z - P.z), left = d.length(); g.t += dt; if (g.t > 0.3 && this.axis2().lengthSq()) { this.go = null; this.standUp(); return; }
    // go round the telescope, never through it
    if (R.base) { const a = Math.atan2(P.z, P.x), b = Math.atan2(g.p.z, g.p.x); let w = b - a; w -= Math.PI * 2 * Math.round(w / (Math.PI * 2)); const k = clamp(-(P.x * d.x + P.z * d.z) / (d.lengthSq() || 1)), near = Math.hypot(P.x + d.x * k, P.z + d.z * k); if (near < 0.72 && Math.abs(w) > 0.25 && Math.hypot(P.x, P.z) < 3) { const n = a + Math.sign(w) * Math.min(Math.abs(w), 0.55), r = clamp(Math.hypot(P.x, P.z), 0.85, 1.25); d.set(Math.cos(n) * r - P.x, 0, Math.sin(n) * r - P.z); } }
    const v = left < 0.025 ? 0 : Math.min(2.2, left * 5 + 0.25), dl = d.length() || 1; this.vel.lerp(d.multiplyScalar(v / dl), 1 - Math.exp(-dt * 10)); P.x += this.vel.x * dt; P.z += this.vel.z * dt; this.knockT = Math.max(this.knockT, 0.1); this.collide(); P.y += (this.yard.ground(P.x, P.z) - P.y) * (1 - Math.exp(-dt * 13)); this.stride(dt);
    const eye = this.crouch ? 0.86 : 1.58, l = g.look.clone().sub(V(P.x, P.y + eye, P.z)), wy = Math.atan2(-l.x, -l.z), wp = Math.atan2(l.y, Math.hypot(l.x, l.z)); let dy = wy - this.yaw; dy -= Math.PI * 2 * Math.round(dy / (Math.PI * 2)); const e = 1 - Math.exp(-dt * 6.5); this.yaw += dy * e; this.pitch += (wp - this.pitch) * e;
    if (left < g.far - 0.01) { g.far = left; g.still = 0; } else g.still += dt; if ((left < 0.04 || g.still > 0.4) && (Math.abs(dy) < 0.07 || g.still > 0.9) || g.t > 6) { this.go = null; this.vel.set(0, 0, 0); g.then(); }
  }
  private standUp() { if (this.ducked) { this.ducked = false; this.crouch = false; } }
  private stride(dt: number) { const mass = this.carried.reduce((n, i) => n + PART[i].mass, 0), v = Math.hypot(this.vel.x, this.vel.z), b0 = this.bob; this.bob += v * dt * 1.35; if (Math.floor(this.bob) !== Math.floor(b0) && v > 0.4) this.sound.step(this.surface(), v, clamp(mass / 25)); }
  /** The level direction from the front of the telescope to the back, or from the mount to you if it points straight up. */
  private behind() { const d = this.rig.pointing()?.dir.clone().multiplyScalar(-1).setY(0), b = d && d.length() > 0.12 ? d : V(this.pos.x, 0, this.pos.z); return b.lengthSq() ? b.normalize() : V(0, 0, 1); }
  /** Where you stand for each job, and what you face. */
  private station(m: Mode): { p: THREE.Vector3; look: THREE.Vector3; duck?: boolean } | null {
    const R = this.rig, at = (o: THREE.Object3D) => o.getWorldPosition(V()); R.pose();
    if (m === 'eyepiece') { const o = R.eyeFrame(); if (!o) return null; const e = at(o), h = V(0, 1, 0).transformDirection(o.matrixWorld).setY(0), out = h.length() > 0.4 ? h.normalize() : this.behind(); return { p: e.clone().addScaledVector(out, 0.4), look: e, duck: e.y < 1.25 }; }
    if (m === 'finder') { const o = this.models[R.finder]?.extra.eye as THREE.Object3D | undefined; if (!o) return null; const e = at(o); return { p: e.clone().addScaledVector(this.behind(), 0.42), look: e, duck: e.y < 1.25 }; }
    if (m === 'polar') { const o = R.nodes?.polar; if (!o) return null; const e = at(o), h = R.polarAxis().multiplyScalar(-1).setY(0).normalize(); return { p: e.clone().addScaledVector(h, 0.5), look: e, duck: e.y < 1.3 }; }
    if (m === 'grab' && R.scope) { const c = this.tubeMid(); return { p: c.clone().addScaledVector(this.behind(), this.tubeBack()), look: c }; }
    if (m === 'balance') { const k = R.head === 'heavyEq' ? 1.2 : 1; return { p: V(0.2, 0, 0.72 * k), look: V(0.02, 1.12 * k, 0) }; }
    if (m === 'aim' || m === 'tilt') { const h = R.nodes ? at(R.nodes.alt) : V(0, 1, 0), y = R.polarAz, z = R.head === 'heavyEq' ? 1.25 : 1; return { p: (m === 'aim' ? V(0, 0, 0.98 * z) : V(0.86 * z, 0, 0.3)).applyAxisAngle(V(0, 1, 0), y), look: h }; }
    if (m === 'level' && R.base) { const v = this.models[R.base].extra.view as THREE.Object3D | undefined; if (!v) return null; const e = at(v), l = Math.hypot(e.x, e.z) || 1; return { p: V(e.x / l * 0.85, 0, e.z / l * 0.85), look: V(e.x * 0.6, 0.8, e.z * 0.6) }; }
    if (m === 'pad') { const e = at(this.pad.model.group), l = Math.hypot(this.pos.x, this.pos.z) || 1; return { p: V(this.pos.x / l * 1.0, 0, this.pos.z / l * 1.0), look: e }; } return null;
  }
  private tubeMid() { const R = this.rig, b = this.box(R.scope); return b.getCenter(V()).setZ(0).applyMatrix4(this.models[R.scope].group.matrixWorld); }
  /** Height of the middle of the tube above its mounting bar. */
  private tubeAxis() { const b = this.box(this.rig.scope), sm = this.models[this.rig.scope].extra as { front: THREE.Object3D }; return sm.front?.position.y || (b.min.y + b.max.y) / 2; }
  private tubeBack() { const b = this.box(this.rig.scope); return clamp(b.max.z + 0.42, 0.78, 1.05); }
  enter(m: Mode) {
    const full = this.handsFull(m); if (full) return this.say(full); if (m === 'eyepiece' && !this.rig.ready) return this.begin(m); const s = this.station(m); if (!s) return this.begin(m); if (this.mode !== 'walk') { this.pos.set(s.p.x, this.pos.y, s.p.z); return this.begin(m); } this.walkTo(s.p, s.look, () => this.begin(m), s.duck);
  }
  private begin(m: Mode) {
    const full = this.handsFull(m); if (full) return this.say(full);
    if (m === 'eyepiece' && !this.rig.ready) return this.say(this.rig.eyepiece ? 'The eyepiece needs a star diagonal here' : 'There is no eyepiece in the telescope'); this.camFrom.p.copy(this.cam.position); this.camFrom.q.copy(this.cam.quaternion); this.camT = this.optical ? 0.75 : 0; this.mode = m; this.lean = 1; this.hintT = 9; this.hover = null; this.slewV.set(0, 0); this.wheel = 0; this.sound.click();
  }
  leave() { const m = this.mode; if ((m === 'aim' || m === 'tilt') && this.rig.polarError() > 0.25 * DEG) this.progress.polarDone = false; if (m === 'polar') { const ok = this.rig.polarError() < 0.25 * DEG; if (ok && !this.progress.polarDone) { this.say('The mount is polar aligned'); this.pad.reset(); } this.progress.polarDone = ok; if (!ok) this.say('Polaris is not in the small circle'); } if (m === 'grab' && this.rig.screwed < 4) { this.slipLoose(0.8); this.say('The mount moved. Its hand screws are loose'); } if (m === 'balance') { this.rig.dswing = 0; if (this.rig.scope) this.say(this.rig.balanced ? 'The mount is balanced and locked' : R0(this.rig));  } if (m === 'finder' || m === 'eyepiece') this.fade = 1; this.reticle.clear(); this.camFrom.p.copy(this.cam.position); this.camFrom.q.copy(this.cam.quaternion); this.camT = 0; this.mode = 'walk'; this.standUp(); this.sound.click(); this.onChange(); }
  get optical() { return this.mode === 'eyepiece' || this.mode === 'finder' || this.mode === 'polar'; }
  /** Puts a finished telescope on the pad without the walking about. */
  quickSetup(scope: keyof typeof SCOPES, head: string, tidy = true) {
    this.clearRig(); const S = SCOPES[scope]; const ids = scope === 'dob' ? ['dobBase', 'dob'] : [head === 'heavyEq' ? 'heavyTripod' : 'tripod', head, ...(head === 'eq' ? ['w5a', 'w5b'] : head === 'heavyEq' ? ['w10a', 'w10b', 'w10c'] : []), scope]; if (head === 'eq' || head === 'heavyEq') ids.push('controller'); ids.push('finder850'); if (S.diagonal) ids.push('diagonal'); ids.push('e32');
    for (const i of ids) this.rig.attach(i); const R = this.rig; R.tiltX = R.tiltZ = 0; R.screws.fill(1); R.setCap(false); R.finderX = R.finderY = 0; R.polarAz = 0.02 * DEG; R.polarAlt = -0.015 * DEG; R.focus = R.bestFocus; this.autoBalance(); this.progress.finderAligned = true; this.progress.polarDone = true; this.pad.reset(); this.pad.aligned = R.equatorial; R.pose(); if (tidy) this.sound.clunk(8); this.onChange();
  }
  private autoBalance() { const R = this.rig; if (!R.equatorial) return; const h = R.headSpec!; while (R.weights.length) { for (let p = h.bar[0]; p < h.bar[1] - (R.weights.length - 1) * h.weightStep; p += 0.002) { R.packWeights(p); if (Math.abs(R.raTorque()) < R.raTolerance * 0.5) break; } if (Math.abs(R.raTorque()) < R.raTolerance || R.raTorque() > 0) break; const w = R.weights[R.weights.length - 1]; R.detach(w); this.putHome(w, true); } for (R.slide = -0.12; R.slide < 0.12; R.slide += 0.001) if (Math.abs(R.decTorque()) < R.decTolerance * 0.4) break; }
  clearRig() { this.phys.remove('rig'); this.tip = 0; this.uprightRoot(); this.pad.reset(); for (const id of [...this.rig.parts()].reverse()) if (this.rig.parts().includes(id)) for (const x of this.rig.detach(id)) this.putHome(x, true); this.tidy(); this.rig.swing = this.rig.dswing = 0; this.goto = null; }
  toTitle() { this.putHome('headlamp', true); this.laser = false; this.crouch = false; this.titleScene(); }
  private titleScene() { this.quickSetup('sct8', 'eq', false); const s = this.rig.solve(V(-0.62, 0.62, 0.55).normalize()); if (s) this.rig.setAngles(s.a, s.d); this.yard.setLights({ porch: 1, strings: 1, living: 1, kitchen: 1 }); this.yard.shed = 1; this.adapt = 0.75; { const E = this.sky.eph; let k = 0; while (E.sunAlt > -11 && k++ < 60) E.set(E.ms + 2 * 60000); } }
  startLesson(id: string) { this.lesson = LESSONS.find((l) => l.id === id)!; this.clearRig(); this.rig.forgetFinders(); this.rig.collimation = {}; for (const p of PARTS) if (p.kind === 'tool') this.putHome(p.id, true); this.crouch = false; this.watchT = 0; this.tips = { V: 26, T: 26 }; this.setNight(this.lesson.night, id === 'faint' ? -14 : -6.5); this.target = TARGETS.find((t) => t.id === this.lesson.target) ?? null; this.progress.plan = undefined; if (id === 'first') this.planNight(); this.powers.clear(); Object.assign(this.progress, { finderAligned: false, polarDone: false, usedPowers: 0, usedMask: false }); this.yard.setLights({ porch: 1, strings: 1, living: 1, kitchen: 1, den: 1 }); this.yard.shed = 2; if (this.yard.house.doorOpen) this.yard.house.toggleDoor(); this.adapt = 0; this.laser = false; this.pos.set(-1.35, HOUSE.floor, -12.9); this.yaw = Math.PI; this.pitch = -0.03; this.mode = 'walk'; this.camT = 1; this.fade = 1; this.lock(); this.sound.start(); this.sound.setWarm(this.night.warm); this.hintT = 14; this.say('Press Tab to open your Field Guide', 9); this.refreshEnv(); this.onChange(); }
/** Sets the date and starts the night with the Sun this far below the horizon: dusk, unless a lesson needs the dark. */
  setNight(id: string, sun = -6.5) {
    this.night = NIGHTS.find((n) => n.id === id)!; const E = this.sky.eph, set = (m: number) => { E.set(m); return E.sunAlt; }; let ms = this.night.ms() || Date.now(), k = 0;
    if (!this.night.ms() && set(ms) < sun) { /* it is already dark outside: use the time it is now */ } else { while (set(ms) > sun && k++ < 200) ms += 10 * 60000; while (set(ms) < sun && k++ < 900) ms -= 2 * 60000; }
    E.set(ms); this.over = false; this.seenTonight = []; this.sky.tick(this.time); this.sound.setWarm(this.night.warm); this.envT = 0.01; this.seeing = 0.9 + Math.random() * 0.6;
  }
  season: Season = SEASONS.some(([k]) => k === store.get<string>('season', '')) ? store.get('season', 'autumn') as Season : 'autumn'; moonPick: MoonChoice = MOONS.some(([k]) => k === store.get<string>('moon', '')) ? store.get('moon', 'half') as MoonChoice : 'half';
  /** The start screen: pick the time of year and the Moon, and see that sky behind the title. */
  chooseNight(season: Season, moon: MoonChoice) { this.season = season; this.moonPick = moon; store.set('season', season); store.set('moon', moon); const ms = realNight(season, moon); CHOSEN.ms = () => ms; CHOSEN.warm = season !== 'winter'; CHOSEN.note = `${localDate(ms)}. ${MOONS.find(([k]) => k === moon)![1]}.`; }
  /** The best two things to start with on this night, an hour and a half after it begins. */
  private planNight() {
    const E = this.sky.eph, t0 = E.ms; E.set(t0 + 90 * 60000); const pick = ['Moon', 'Jupiter', 'Saturn', 'Mars', 'Venus', 'M45', 'M13', 'Albireo', 'M44', 'Mizar'].map((id) => TARGETS.find((t) => t.id === id)!).filter((t) => t && this.altAz(t).alt > 22).slice(0, 2);
    this.progress.plan = pick.map((t) => { const { az, alt } = this.altAz(t), w = where(az, alt), name = t.id === 'Moon' ? 'the Moon' : t.name.replace(/^The /, 'the '); return { id: t.id, name, where: `${alt > 72 ? 'It is' : 'Look'} ${w}. Choose it in this guide and press T for a laser that points at it.`, why: t.see }; }); E.set(t0); this.target = pick[0] ?? null;
  }
  /** Morning ends the night: there is nothing left to see. */
  private dawn(dt: number) { if (this.mode === 'title' || this.over || this.paused) return; const a = this.sky.eph.sunAlt, E = this.sky.eph, rising = E.sun.x > 0; if (rising && a > -12 && !this.warned) { this.warned = true; this.say('It is starting to get light', 5); } if (a < -14) this.warned = false; if (rising && a > -1.2) { this.over = true; this.onEnd(); } void dt; }
  private warned = false; onEnd: () => void = () => {};
  wait(min: number) { const to = this.sky.eph.ms + min * 60000; this.sky.eph.set(to); if (this.sky.eph.sun.x > 0 && this.sky.eph.sunAlt > -7) { this.sky.eph.set(to - min * 60000); this.say('It will be morning by then'); return; } if (this.rig.equatorial && this.rig.strain < 0.95) { this.rig.a -= SIDEREAL * min * 60; const u = this.rig.pointing(); if (this.rig.a < -190 * DEG && u) { const s = this.rig.solve(u.dir); if (s) this.rig.a = s.a; } this.rig.pose(); } this.fade = 1; this.envT = 0.01; }
  saveSettings() { store.set('settings', this.settings); this.sound.setVolume(this.settings.volume); this.applyQuality(); this.onChange(); }

  // ---- what is under your gaze ------------------------------------------------------------------
  private findHover(): Hover | null {
    const h = this.lookHover(), R = this.rig, c = this.carried, e = c.find((i) => PART[i].kind === 'eyepiece'), f = c.find((i) => PART[i].kind === 'filter'), on = e ? R.filterOf[e] : ''; if (!e || h?.acts.some((a) => a.key === 'R')) return h;
    const act: Act | null = f && !on ? { key: 'R', label: `screw the ${PART[f].name} into the eyepiece`, run: () => { this.release(f); R.screw(f, e); this.sound.attach('filter', PART[f].mass); this.onChange(); } } : on && c.length < 2 ? { key: 'R', label: `unscrew the ${PART[on].name}`, run: () => { R.detach(on); this.models[on].group.position.setFromMatrixPosition(this.models[e].group.matrixWorld); this.models[on].group.updateMatrixWorld(true); this.pick(on); } } : null;
    return act ? h ? { ...h, acts: [...h.acts, act] } : { objs: [], acts: [act] } : h;
  }
  private lookHover(): Hover | null {
    const o = this.cam.position, d = V(0, 0, -1).applyQuaternion(this.cam.quaternion); this.ray.set(o, d); this.ray.far = 3.2; this.ray.layers.set(0); const R = this.rig;
    const hit = (g: THREE.Object3D) => { const h = this.ray.intersectObject(g, true).find((x) => (x.object as THREE.Mesh).isMesh && x.object.visible); return h ? h.distance : Infinity; };
    let blocked = ''; const see = (p: THREE.Vector3, r: number, far: number) => { const v = p.clone().sub(o), l = v.length(); return l < far && v.normalize().angleTo(d) < Math.max(0.1, r / l); };
    if (this.wearing && see(this.homes.headlamp.pos.clone().add(V(0, 0.09, 0)), 0.16, 2.4)) return { objs: [], acts: [{ key: 'E', label: 'hang the headlamp up', run: () => { this.putHome('headlamp'); this.onChange(); } }] };
    for (const id of this.carried) {
      const home = this.homes[id].pos, kind = PART[id].kind, small = this.slots[id], inPlace = small ? see(this.casePos, 0.42, 2.3) : see(home.clone().add(V(0, kind === 'base' ? 0.4 : kind === 'tool' || kind === 'control' ? 0 : 0.1, 0)), kind === 'tool' || kind === 'control' ? 0.2 : 0.5, 2.5);
      if (inPlace) { const G = small ? null : this.showGhost(id, true); return { objs: small ? [small] : [G!], acts: [{ key: 'E', label: small ? `put the ${PART[id].name} back in its slot` : `put the ${PART[id].name} back`, run: () => { this.release(id); this.putHome(id); this.onChange(); } }] }; }
      if (kind === 'tool' || this.tip) continue; const flat = Math.hypot(o.x, o.z), reachy = kind === 'base' ? 2.1 : twoHanded(id) ? 1.75 : 1.6, f = R.fit(id), near = (flat < reachy && [0.05, 0.6, 1.05, 1.45].some((y) => see(V(0, y, 0), 0.6, 2.4))) || (f.ok && flat < reachy + 0.5 && see(V().setFromMatrixPosition(R.socket(id).matrixWorld), 0.4, 1.7)); if (!near) continue; if (!f.ok) { blocked ||= f.why!; continue; }
      if (kind === 'weight') { const [a, b] = R.nextWeight(), m = R.nodes!.bar!.matrixWorld, s = V().setFromMatrixPosition(m), u = V(0, 1, 0).transformDirection(m), w = o.clone().sub(s), k = u.dot(d), t = (w.dot(u) - k * w.dot(d)) / Math.max(1e-3, 1 - k * k); this.ghostAt = clamp(t, a, Math.max(a, b)); } const G = this.showGhost(id), at = this.ghostAt; return { objs: [G], acts: [{ key: 'E', label: kind === 'control' ? 'plug the hand controller into the mount' : kind === 'weight' ? 'slide the weight onto the bar' : kind === 'base' ? `set down the ${PART[id].name}` : `attach the ${PART[id].name}`, run: () => this.place(id, at) }] };
    }
    let best: Hover | null = null, dist = 3.2; const M = this.models;
    // loose gear: small things get some forgiveness
    let soft: string | null = null, softA = 0.062; const fitted = new Set([...R.parts(), ...Object.values(R.filterOf)]);
    for (const p of PARTS) { if (fitted.has(p.id) || this.carried.includes(p.id) || (p.id === 'headlamp' && this.wearing)) continue; const g = M[p.id].group, c = V().setFromMatrixPosition(g.matrixWorld); if (c.distanceTo(o) > 4.2) continue; const t = hit(g); if (t < dist) { dist = t; best = this.pickHover(p.id); soft = null; } else if (['eyepiece', 'filter', 'barlow', 'diagonal', 'finder', 'tool', 'control', 'weight', 'mask'].includes(p.kind)) { const v = (p.id === 'headlamp' && !this.phys.loose.has(p.id) ? c.add(V(0, 0.08, 0)) : c.add(V(0, 0.03, 0))).sub(o), l = v.length(), a = v.normalize().angleTo(d) * (p.kind === 'eyepiece' || p.kind === 'filter' ? 1 : 0.7); if (a < softA && l < 2.4 && l < dist + 0.12) { softA = a; soft = p.id; } } }
    if (soft && dist > 0.2) best = this.pickHover(soft);
    if (!best) for (const id of ['tripod', 'heavyTripod', 'dobBase', 'dob']) if (!fitted.has(id) && !this.carried.includes(id)) { const c = this.box(id).getCenter(V()).applyMatrix4(M[id].group.matrixWorld), v = c.sub(o), l = v.length(); if (l < 2.7 && v.normalize().angleTo(d) < 0.36 / l) { best = this.pickHover(id); break; } } // you can see straight between a tripod's legs
    const consider = (t: number, h: () => Hover) => { if (t < dist) { dist = t; best = h(); } };
    if (R.controller && !this.tip) { const p = V().setFromMatrixPosition(this.pad.model.group.matrixWorld).sub(o), l = p.length(); if (l < 2.2 && p.normalize().angleTo(d) < 0.07 / l) return this.rigHover('controller'); }
    if (R.base && !this.tip) { // parts are nested inside each other, so find which one the nearest surface belongs to
      const owner = new Map<THREE.Object3D, string>(R.parts().map((p) => [M[p].group, p])), h = this.ray.intersectObject(R.root, true).find((x) => { for (let n: THREE.Object3D | null = x.object; n; n = n.parent) if (!n.visible) return false; return true; });
      if (h) { let n: THREE.Object3D | null = h.object; while (n && !owner.has(n)) n = n.parent; if (n) consider(h.distance, () => this.rigHover(owner.get(n!)!)); }
      let near = 1, pickd = ''; for (const id of [R.eyepiece, R.finder, R.diagonal ? 'diagonal' : ''].filter(Boolean)) { const m = M[id].group.children[0] as THREE.Mesh; m.geometry.computeBoundingBox(); const c = m.localToWorld(m.geometry.boundingBox!.getCenter(V())), v = c.sub(o), l = v.length(), q = v.normalize().angleTo(d) / (0.045 / l + 0.02) * (id === 'diagonal' ? 1.6 : 1); if (l < Math.min(2.4, dist + 0.15) && q < near) { near = q; pickd = id; } } if (pickd) best = this.rigHover(pickd);
      if (!best && R.base) { const v = V(0, 0.5, 0).sub(o), l = v.length(); if (l < 3 && v.normalize().angleTo(d) < 0.4 / l) best = this.rigHover(R.base); }
    }
    for (const c of this.chairs) { const v = V(c.x, 0.5, c.z).sub(o), l = v.length(); if (l < 2 && v.normalize().angleTo(d) < 0.3 && l < dist) { dist = l; best = { objs: [], acts: [{ key: 'E', label: 'sit down', run: () => this.sitDown(c) }] }; } }
    if (this.yard.house.roomAt(o.x, o.z) && !this.tip) { const T = this.yard.house.things; for (const t of T.list) { if (t.room && t.room !== T.viewer.room) continue; if (t.objs.every((g) => g.getWorldPosition(V()).distanceToSquared(o) > 20)) continue; const r = Math.min(...t.objs.map(hit)); if (r < Math.min(dist, t.reach ?? 2.1)) { dist = r; best = { objs: t.objs, acts: [{ key: 'E', label: t.label(), run: () => { t.use(); this.onChange(); } }], at: o.clone().addScaledVector(d, r), pose: 'flat' }; } }
      for (const s of T.seats) { const v = s.at.clone().sub(o), l = v.length(); if (l < 2.2 && l - s.r < dist && v.normalize().angleTo(d) < Math.atan2(s.r, l)) { const sit = (key: 'E' | 'R'): Act => ({ key, label: s.label, run: () => this.sitDown(s) }); if (s.label === 'sit down' && best && dist < l) { (best as Hover).acts.push(sit('R')); continue; } dist = Math.max(0, l - s.r); best = { objs: [], acts: [sit('E')] }; } } }
    const spot = (p: THREE.Vector3, r: number, a: () => Act, obj?: THREE.Object3D) => { const v = p.clone().sub(o), l = v.length(); if (l < 2.6 && v.normalize().angleTo(d) < r / l && l < dist + 0.3) { dist = l; best = { objs: obj ? [obj] : [], acts: [a()], at: p, pose: 'point' }; } };
    if (R.nodes && R.head && !this.tip) for (let i = 0; i < R.nodes.screws.length; i++) { const tight = R.screws[i] >= 1; if (tight && R.scope) continue; spot(this.screwAt(i).add(V(0, 0.017, 0)), 0.03, () => ({ key: 'E', label: tight ? 'undo the hand screw' : 'tighten the hand screw', run: () => this.useScrew(i) }), R.nodes!.screws[i]); }
    const Y = this.yard, H = Y.house; for (const w of H.switches) { if (o.clone().sub(w.pos).dot(w.normal) < 0.05) continue; const n = LIGHTS[w.light].name; spot(w.pos, 0.13, () => ({ key: 'E', label: `turn ${Y.on[w.light] ? 'off' : 'on'} the ${n}`, run: () => { Y.on[w.light] = Y.on[w.light] ? 0 : 1; this.sound.lightSwitch(!!Y.on[w.light]); this.envT = 0.6; this.onChange(); } }), w.group); }
    { const v = H.doorPos.clone().sub(o), l = v.length(), flat = Math.hypot(v.x, v.z); if (flat < 2 && Math.abs(v.x) < 1.6 && dist > l - 0.25 && (H.doorOpen ? flat < 1.7 && Math.abs(d.y) < 0.75 && v.setY(0).normalize().angleTo(d.clone().setY(0).normalize()) < 0.45 : this.ray.ray.intersectBox(DOORWAY, V()) !== null) && !best) best = { objs: H.doorObjs, acts: [{ key: 'E', label: H.doorOpen ? 'close the back door' : 'open the back door', run: () => { H.toggleDoor(); this.sound.door(H.doorOpen); this.onChange(); } }], at: H.doorPos.clone().setY(1.36), pose: 'flat' }; }
    spot(this.yard.shedSwitch, 0.17, () => ({ key: 'E', label: ['switch the shed to red light', 'switch the shed to white light', 'turn the shed light off'][this.yard.shed], run: () => { const Y = this.yard; Y.shed = ((Y.shed + 1) % 3) as 0 | 1 | 2; this.sound.lightSwitch(Y.shed > 0, true); this.sound.tubeLight(Y.shed === 2); this.envT = 0.6; this.onChange(); } })); return best ?? (blocked ? { objs: [], acts: [], note: blocked } : null);
  }
  private chairAt = this.chairs[0]; private rose = V();
  private sitDown(c: Game['chairs'][0]) { this.chairAt = c; this.rose.copy(this.pos); this.enter('chair'); this.pitch = c.lie ? 1.35 : c.yaw === undefined ? 0.7 : -0.05; if (c.yaw !== undefined) this.yaw = c.yaw; }
  private pickHover(id: string): Hover { const no = this.noRoom(id); if (no) return { objs: [this.models[id].group], acts: [], note: no }; if (id === 'headlamp') return { objs: [this.models[id].group], acts: [{ key: 'E', label: 'put the headlamp on', run: () => this.pick(id) }] }; return { objs: [this.models[id].group], acts: [{ key: 'E', label: `pick up the ${PART[id].name}${this.rig.filterOf[id] ? `, with the ${PART[this.rig.filterOf[id]].name} on it` : ''}`, run: () => this.pick(id) }] }; }
  private rigHover(id: string): Hover {
    const big = this.handsFull('eyepiece'); if (big) return { objs: [], acts: [], note: big };
    const R = this.rig, k = PART[id].kind, M = this.models, x: Act = { key: 'X', label: k === 'eyepiece' || k === 'barlow' ? 'take it out' : k === 'base' ? `carry the ${PART[id].name} away` : `take the ${PART[id].name} off`, run: () => this.takeOff(id) }, own = (i: string) => M[i].group.children.filter((c) => !fittedRoots.has(c)), fittedRoots = new Set<THREE.Object3D>(R.parts().map((p) => M[p].group)); let objs: THREE.Object3D[] = own(id); if ((k === 'diagonal' || k === 'barlow') && (R.eyepiece || (k === 'diagonal' && R.barlow))) return this.rigHover(R.eyepiece || 'barlow');
    const act = (label: string, run: () => void, extra: Act[] = [x]): Hover => ({ objs, acts: [{ key: 'E', label, run }, ...extra] });
    if (k === 'base' && id !== 'dobBase') { objs = M[id].group.children.filter((c) => c !== M[id].extra.top); return act('level the tripod', () => this.enter('level')); }
    if (k === 'base') { if (R.scope) return act('move the telescope', () => this.enter('grab'), []); return { objs, acts: [x] }; }
    if (k === 'weight') { return act(R.scope ? 'unlock the mount and balance it' : 'slide the weights', () => { this.slideSel = id; this.enter('balance'); }); }
    if (k === 'head') { objs = this.headMeshes(id); const turn = () => this.enter('aim'), look = () => this.enter('polar'); return R.equatorial ? act('look through its polar scope', look, [{ key: 'R', label: 'turn the mount', run: turn }, { key: 'Z', label: 'tilt it', run: () => this.enter('tilt') }, x]) : R.scope ? act('move the telescope', () => this.enter('grab'), []) : { objs, acts: [x] }; }
    if (k === 'control') return act('use the hand controller', () => this.usePad(), [{ ...x, label: 'unplug it' }]);
    if (k === 'mask') return act('take the mask off', () => { this.takeOff('mask'); }, []);
    if (k === 'scope') { objs = [M[id].group.children[0]]; if (R.capOn) { objs = [M[id].extra.cap]; return act('take off the dust cap', () => { R.setCap(false); this.sound.clunk(0.6); this.onChange(); }); } return act('move the telescope', () => this.enter('grab')); }
    if (k === 'finder') return act('look through the finder', () => this.enter('finder')); return act('look through the telescope', () => this.enter('eyepiece'));
  }
  private headMeshes(id: string) { const n = this.models[id].extra, out: THREE.Object3D[] = []; for (const g of [n.az, n.alt, n.ra, n.dec]) out.push(g.children[0]); return out; }
  private ghostAt = 0; private showGhost(id: string, home = false): THREE.Object3D { let g = this.ghosts[id]; if (!g) { g = this.models[id].group.clone(true); g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = this.ghostMat; m.castShadow = m.receiveShadow = false; m.renderOrder = 11; } }); this.ghosts[id] = g; } if (home) { this.scene.add(g); g.position.copy(this.homes[id].pos); g.rotation.copy(this.homes[id].rot); this.ghost = g; return g; } this.rig.socket(id).add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1); if (id === 'controller') { g.position.copy(PAD_REST.p); g.quaternion.copy(PAD_REST.q); } if (PART[id].kind === 'weight') g.position.y = this.ghostAt; this.ghost = g; g.updateMatrixWorld(true); return g; }

  // ---- frame ------------------------------------------------------------------------------------
  frame(dt: number) {
    dt = Math.min(dt, 0.05); this.dt = dt; this.time += dt; const t = this.time, R = this.rig; if (this.ghost) { this.ghost.removeFromParent(); this.ghost = undefined; }
    // The night runs fast while you walk about, and at its true speed when you are watching the sky or aiming by hand.
    { const still = this.optical || ['grab', 'pad', 'title', 'balance', 'level', 'aim', 'tilt'].includes(this.mode) || (R.simple && !!R.scope && Math.hypot(this.pos.x, this.pos.z) < 3.5), want = still ? 1 : CLOCK; this.speed += (want - this.speed) * (1 - Math.exp(-dt * (want < this.speed ? 9 : 0.8))); }
    this.sound.water(this.yard.house.things.running); if (this.mode !== 'title') this.gnomeTick(dt);
    if (!this.paused) this.sky.eph.ms += dt * 1000 * this.rate * this.speed; this.sky.lamps = this.yard.stray; this.sky.tick(t); this.yard.update(dt, t, this.sky.moonDir(), this.sky.moonlight, this.sky.light); this.dawn(dt); { const Y = this.yard, room = this.mode === 'title' ? null : Y.house.roomAt(this.pos.x, this.pos.z); this.sound.update(dt, { pos: this.cam.position, yaw: this.yaw, zone: (room ?? (Y.inShed(this.pos.x, this.pos.z) ? 'shed' : 'outside')) as Zone, doorOpen: Y.house.doorOpen, breeze: 0.4 + 0.3 * Math.sin(t * 0.07) + 0.2 * Math.sin(t * 0.19 + 2) }); } this.mount(dt); this.physics(dt);
    const L = this.look; if (!this.paused) { if (this.fitting) this.stepFit(dt); else if (this.go) this.stepGo(dt); else if (this.screw) this.stepScrew(dt); else this.control(dt); } if (this.looseT > 0 && (this.looseT -= dt) <= 0 && this.rig.scope && this.rig.screwed < 2 && !this.tip && this.phys.ready) { const at = V().setFromMatrixPosition(this.models[this.rig.scope].group.matrixWorld).setY(0); this.sound.topple(); this.topple((at.lengthSq() > 1e-4 ? at.normalize() : V(1, 0, 0)).multiplyScalar(this.rig.parts().reduce((n, i) => n + PART[i].mass, 0) * 2.6)); } L.set(0, 0); this.wheel = 0; this.drag.set(0, 0);
    for (const w of this.tweens) { w.t = Math.min(1, w.t + dt / w.len); const e = 1 - (1 - w.t) ** 3; w.g.position.lerpVectors(w.p0, w.p1, e); w.g.quaternion.slerpQuaternions(w.q0, w.q1, e); if (w.t === 1) w.snd?.(); } this.tweens = this.tweens.filter((w) => w.t < 1);
    this.eyes(dt); this.camera(dt); for (const id of this.carried) this.carry(id, dt); this.pointer(dt); this.hands(dt); this.join(dt);
    if (this.mode === 'walk' && this.camT >= 1 && !this.paused && !this.moving) this.hover = this.findHover(); else if (this.moving) this.hover = null; else if (this.mode !== 'walk') this.hover = null; this.prompt(dt); { const k = seen(this.sky.light.total) / this.envAt; this.scene.environmentIntensity = 0.95 * clamp(k, 0.3, 3); if ((k > 1.7 || k < 0.6) && this.envT <= 0) this.envT = 0.5; } if (this.envT > 0 && (this.envT -= dt) <= 0) this.refreshEnv(); void R; this.draw(t);
    this.quality(dt);
  }
  /** Joints, motors, gravity. */
  private mount(dt: number) {
    const R = this.rig; R.settleBubble(dt); if (!R.nodes) { this.sound.slew(0); return; }
    if (R.equatorial) {
      const h = R.headSpec!, T = R.raTorque(); let want = 0, want2 = 0; if (this.mode === 'balance') this.fallV = 0;
      if (this.mode === 'balance') { const k = R.raTolerance; if (!R.scope) want = 0; else { want = Math.abs(T) < k ? 0 : clamp((T - Math.sign(T) * k * 0.7) / (h.slip * 0.8), -1, 1) * 0.5; const D = R.decTorque(), kd = R.decTolerance; want2 = Math.abs(D) < kd ? 0 : -clamp((D - Math.sign(D) * kd * 0.7) / (kd * 5), -1, 1) * 0.42; } }
      else if (this.mode !== 'grab' && !this.goto && !this.tip) { // the clutch holds a little; past that, the heavy side falls until something stops it
        const g = R.pull, hold = h.slip * (R.slipping && R.scope ? 0.1 : 1); if (R.slipping && R.scope && !this.fallV && Math.abs(g) <= hold && !R.settled) this.fallV = 0.16 * (T > 0 ? 1 : -1);  if (Math.abs(g) > hold || Math.abs(this.fallV) > 0.02) { const dir = Math.abs(this.fallV) > 0.02 ? Math.sign(this.fallV) : Math.sign(g); this.fallV += ((g - dir * hold * 0.55) * 9.81 / R.inertia - this.fallV * 0.5) * dt; if (Math.abs(g) < hold && Math.sign(this.fallV) !== dir) this.fallV = 0;
          const a0 = R.a; R.a = clamp(R.a + this.fallV * dt, -285 * DEG, 105 * DEG); R.pose(); if (!this.falling && Math.abs(this.fallV) > 0.35) { this.falling = true; this.sound.topple(); }
          if (R.clash()) { R.a = a0; R.pose(); const v = Math.abs(this.fallV); if (v > 0.3) this.slam(v); this.fallV = v > 0.3 ? this.fallV * -0.3 : 0; if (v <= 0.3) this.falling = false; } } else { this.fallV = 0; this.falling = false; } }
      this.swingV += ((want - R.swing) * 9 - this.swingV * 2.6) * dt; R.swing += this.swingV * dt; this.dswingV += ((want2 - R.dswing) * 9 - this.dswingV * 2.6) * dt; R.dswing += this.dswingV * dt; if (Math.abs(R.swing) + Math.abs(this.swingV) < 1e-5 && !want) R.swing = this.swingV = 0; if (this.mode !== 'balance' && Math.abs(R.dswing) < 1e-4) R.dswing = this.dswingV = 0;
      if (this.mode === 'balance' && R.scope) { const e = 1 - Math.exp(-dt * 5); R.a += (0 - R.a) * e; R.d += (-40 * DEG - R.d) * e; }
      else if (R.scope && !R.slipping && !this.tip && !this.paused && this.mode !== 'grab' && !this.goto) { // sidereal drive: poor balance makes it hunt and lag
        this.strainPh += dt; const s = R.strain, wob = s > 0.02 ? 1 - s * (0.45 + 0.9 * Math.sin(this.strainPh * 0.9) * Math.sin(this.strainPh * 0.37)) : 1; R.a -= SIDEREAL * dt * this.rate * this.speed * wob; if (R.a < -194 * DEG) this.say('The mount cannot turn any further'); }
      if (this.mode !== 'balance' && this.mode !== 'grab' && !this.goto && !R.scope && !R.weights.length) { const e = 1 - Math.exp(-dt * 3); R.a += (-90 * DEG - R.a) * e; R.d += -R.d * e; }
    } else { R.swing = R.dswing = 0; }
    let v = 0; if (this.goto) { const g = this.goto, m = 5 * DEG * 6, stp = (c: number, w: number) => { const q = w - c, s = Math.min(Math.abs(q), Math.min(m, Math.abs(q) * 3 + 0.0006) * dt); v = Math.max(v, s / dt / m); return c + Math.sign(q) * s; }; if (this.pad.goal && R.equatorial) { const s = R.solve(this.pad.goal.dir(), true); if (s && Math.abs(s.a - this.goto.a) < 0.3) { this.goto.a = s.a + this.startOff.a; this.goto.d = s.d + this.startOff.d; } } R.a = stp(R.a, g.a); R.d = stp(R.d, g.d); if (Math.abs(R.a - g.a) + Math.abs(R.d - g.d) < 2e-6) { const t = this.pad.goal; this.goto = null; this.pad.goal = null; this.sound.click(); if (t && !this.pad.aligned) { this.pad.star = t; this.pad.waiting = true; this.say(`The mount is close to ${t.name}. Centre it, then press G`, 6); } else if (t) this.say(`Pointing at ${t.name}`); } }
    if (R.equatorial) this.sound.slew(this.goto ? v : Math.min(0.3, this.slewV.length() * 0.3)); else this.sound.slew(0); R.pose(); this.shake *= Math.exp(-dt * 2.4);
  }
  private fallV = 0; private falling = false; private dt = 0.016; private expo = 1.9; private swingV = 0; private dswingV = 0;
  private axis2() { const k = this.keys; return V((k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)); }
  private control(dt: number) {
    const k = this.keys, R = this.rig, fast = k.has('ShiftLeft') || k.has('ShiftRight'), x = this.axis2(), m = this.mode; if (['walk', 'grab', 'chair'].includes(m) || m === 'level' || m === 'balance' || m === 'aim' || m === 'tilt') { if (m !== 'level' && m !== 'balance' && m !== 'aim' && m !== 'tilt') { this.yaw -= this.look.x; this.pitch = clamp(this.pitch - this.look.y, -1.5, 1.55); } }
    if (m === 'walk') {
      const mass = this.carried.reduce((n, i) => n + PART[i].mass, 0), sp = (this.crouch ? 1.1 : fast ? 3.9 : 2.1) * (mass > 8 ? lerp(1, 0.42, clamp((mass - 8) / 16)) : 1), f = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = V(-f.z, 0, f.x), w = f.multiplyScalar(x.y).add(r.multiplyScalar(x.x)); if (w.lengthSq() > 1) w.normalize(); w.multiplyScalar(sp); this.vel.lerp(w, 1 - Math.exp(-dt * 11)); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.collide(); const g = this.yard.ground(this.pos.x, this.pos.z); this.pos.y += (g - this.pos.y) * (1 - Math.exp(-dt * 13));
      this.stride(dt);
    } else if (m === 'level') { const s = (fast ? 0.35 : 1.3) * DEG * dt; R.tiltZ += x.x * s; R.tiltX -= x.y * s; const l = R.tiltAngle, mx = 3.4 * DEG; if (l > mx) { R.tiltX *= mx / l; R.tiltZ *= mx / l; } R.pose(); }
    else if (m === 'balance') { const h = R.headSpec, l = this.sliders; if (!h || !l.length) return; if (!l.includes(this.slideSel)) this.slideSel = l[0]; const id = this.slideSel; if (!x.x) { this.slideStop = false; return; }
      // D always moves it towards the right of the picture
      const tube = id === R.scope, ax = tube ? V(0, 0, -1).applyQuaternion(R.nodes!.saddle.getWorldQuaternion(new THREE.Quaternion())) : V(0, 1, 0).applyQuaternion(R.nodes!.bar!.getWorldQuaternion(new THREE.Quaternion())), side = ax.dot(V(1, 0, 0).applyQuaternion(this.cam.quaternion)) < 0 ? -1 : 1, by = side * x.x * dt * (tube ? fast ? 0.012 : 0.045 : fast ? 0.02 : 0.075); let stop = false;
      if (tube) { const to = R.slide + by; R.slide = clamp(to, -0.13, 0.13); stop = R.slide !== to; } else stop = R.slideWeight(id, by); if (stop && !this.slideStop) this.sound.clunk(tube ? 0.8 : 0.5); this.slideStop = stop; }
    else if (m === 'aim') { if (x.lengthSq()) { this.pad.reset(); this.progress.polarDone = false; } R.polarAz -= x.x * (fast ? 7 : 38) * DEG * dt; if (R.polarAz > Math.PI) R.polarAz -= Math.PI * 2; if (R.polarAz < -Math.PI) R.polarAz += Math.PI * 2; R.pose(); }
    else if (m === 'tilt') { if (x.lengthSq()) { this.pad.reset(); this.progress.polarDone = false; } R.polarAlt = clamp(R.polarAlt + x.y * (fast ? 2 : 9) * DEG * dt, (12 - SITE.lat) * DEG, (72 - SITE.lat) * DEG); R.pose(); }
    else if (m === 'polar') { const s = (fast ? 0.05 : 0.42) * DEG * dt; this.turnT = x.x ? this.turnT + dt : 0; const quick = Math.abs(R.polarAz) > 3 * DEG ? 1 + 3 * clamp(this.turnT * 1.5 - 0.3) : 1, hold = (v: number, was: number, m: number) => clamp(v, Math.min(was, -m), Math.max(was, m)); /* the fine bolts only move a little */ if (x.lengthSq()) this.pad.reset(); R.polarAz = hold(R.polarAz + x.x * s * quick / Math.cos(SITE.lat * DEG), R.polarAz, 10 * DEG); R.polarAlt = hold(R.polarAlt - x.y * s, R.polarAlt, 6 * DEG); R.pose(); const was = this.polarLit > 0.5; this.polarLit += ((R.polarError() < 0.2 * DEG ? 1 : 0) - this.polarLit) * (1 - Math.exp(-dt * 10)); if (this.polarLit > 0.5 && !was) this.sound.click(); }
    else if (m === 'grab') { const p = R.solve(V(0, 0, -1).applyQuaternion(this.cam.quaternion)); if (p) { const e = 1 - Math.exp(-dt * 4.5), mx = 1.6 * dt; R.setAngles(R.a + clamp((p.a - R.a) * e, -mx, mx), R.d + clamp((p.d - R.d) * e, -mx, mx)); } if (R.scope) { const c = this.tubeMid(), b = this.tubeBack(), tx = c.x + Math.sin(this.yaw) * b + Math.cos(this.yaw) * -0.12, tz = c.z + Math.cos(this.yaw) * b + Math.sin(this.yaw) * 0.12, dx = tx - this.pos.x, dz = tz - this.pos.z, l = Math.hypot(dx, dz), sp = Math.min(2, l * 5); this.vel.lerp(V(dx, 0, dz).multiplyScalar(l > 0.01 ? sp / l : 0), 1 - Math.exp(-dt * 10)); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.knockT = Math.max(this.knockT, 0.1); this.collide(); this.stride(dt); } }
    else if (m === 'eyepiece' || m === 'finder') this.steer(dt, x, fast);
  }
  private turnT = 0; private polarLit = 0; private focusRate = 0; private focusGo = 0;
  /** Moving the picture: keys and drags always go the way you see, whatever the optics have flipped. */
  private steer(dt: number, x: THREE.Vector3, fast: boolean) {
    const R = this.rig, o = this.optic(); if (!o) return; const fld = o.field * DEG, fx = o.flip === 'none' ? 1 : -1, fy = o.flip === 'invert' ? -1 : 1;
    if (this.mode === 'finder' && fast) { const s = Math.min(fld, 6 * DEG) * 0.16 * dt; R.finderX = clamp(R.finderX + x.x * fx * s, -4 * DEG, 4 * DEG); R.finderY = clamp(R.finderY + x.y * fy * s, -4 * DEG, 4 * DEG); if (x.lengthSq()) { const was = this.progress.finderAligned; this.progress.finderAligned = R.finderTrue; if (!was && R.finderTrue) this.say('The finder is lined up'); } return; }
    if (this.mode === 'eyepiece' && this.keys.has('KeyR') && R.spec && R.spec.obstruction && R.scope !== 'mak') { const c = (R.collimation[R.scope] ??= { x: 0, y: 0 }), s = 0.45 * dt * (fast ? 0.3 : 1); c.x = clamp(c.x + x.x * s, -1, 1); c.y = clamp(c.y + x.y * s, -1, 1); return; }
    const w = new THREE.Vector2(x.x, x.y).multiplyScalar(Math.min(fld, 12 * DEG) * (fast ? 0.1 : 0.42)); this.slewV.lerp(w, 1 - Math.exp(-dt * (R.equatorial ? 9 : 4))); const g = 1 / this.optics.ppr, mx = this.slewV.x * dt - this.drag.x * this.dpr * g, my = this.slewV.y * dt + this.drag.y * this.dpr * g;
    if (Math.abs(mx) + Math.abs(my) > 1e-9 && (x.lengthSq() || this.slewV.length() > fld * 0.004 || this.drag.lengthSq())) { this.goto = null; if (!R.slipping) R.nudge(mx * fx, my * fy); if (R.simple) this.shake = Math.max(this.shake, 0.35); }
    if (this.mode === 'eyepiece' && R.spec) { // slow scrolling moves a small part of the sharp zone at a time; scrolling fast covers distance
      this.focusRate += (Math.abs(this.wheel) / Math.max(dt, 0.004) - this.focusRate) * (1 - Math.exp(-dt * 5));
      if (this.wheel) { const by = focusStep(R.spec.focal / R.spec.aperture, this.focusRate, fast); this.focusGo -= this.wheel * by; this.shake = Math.max(this.shake, (R.simple ? 0.5 : 0.22) * clamp(by / 0.3, 0.12, 1)); }
      const go = Math.abs(this.focusGo) < 1e-4 ? this.focusGo : this.focusGo * (1 - Math.exp(-dt * 13)); this.focusGo -= go; if (go) R.focus = clamp(R.focus + go, -16, 16);
    } else this.focusGo = this.focusRate = 0;
  }
  private collide() {
    const r = 0.27, p = this.pos, v0 = this.vel.clone(); for (const b of this.yard.colliders) { const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= r) continue; if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], i = e.indexOf(Math.min(...e)); if (i === 0) p.x = b.x0 - r; else if (i === 1) p.x = b.x1 + r; else if (i === 2) p.z = b.z0 - r; else p.z = b.z1 + r; } }
    for (const s of this.yard.doors) { const ex = s.x1 - s.x0, ez = s.z1 - s.z0, t = clamp(((p.x - s.x0) * ex + (p.z - s.z0) * ez) / (ex * ex + ez * ez || 1)), dx = p.x - s.x0 - ex * t, dz = p.z - s.z0 - ez * t, d = Math.hypot(dx, dz) || 1e-3, m = 0.25; if (d < m) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); } }
    const blob = (x: number, z: number, R: number, what = '') => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3; if (d < R) { p.x = x + dx / d * R; p.z = z + dz / d * R; const into = -(v0.x * dx + v0.z * dz) / d; if (what && into > 0.6) this.bump(what, V(-dx / d, 0, -dz / d), into); } };
    if (this.rig.base && !this.tip) blob(0, 0, this.rig.base === 'dobBase' ? 0.52 : 0.58, 'rig');
    for (const [id, R] of [['tripod', 0.5], ['heavyTripod', 0.56], ['dobBase', 0.45], ['dob', 0.34]] as const) if (!this.carried.includes(id) && !this.rig.parts().includes(id) && !this.phys.loose.has(id)) blob(this.homes[id].pos.x, this.homes[id].pos.z, R, id);
    for (const [id, l] of this.phys.loose) if (id !== 'rig' && l.mass > 3) { const c = this.box(id).getCenter(V()).applyMatrix4(l.group.matrixWorld); if (Math.abs(c.y - p.y) < 1.2) blob(c.x, c.z, PART[id].kind === 'base' ? 0.5 : 0.36, id); }
  }
  /** Where one carried thing goes, and the hand or hands under it. */
  private grips: Record<string, { p: THREE.Vector3; q: THREE.Quaternion; pose: Pose }> = {};
  private carry(id: string, dt: number) {
    if (this.fitting?.id === id) { const F = this.fitting, m = this.models[id].group.matrixWorld; for (const s of ['left', 'right']) { const h = F.rel[s]; if (h) { const p = V(), q = new THREE.Quaternion(); m.clone().multiply(h.m).decompose(p, q, V()); this.grips[s] = { p, q, pose: h.pose }; } } if (F.stop && (this.leftHand === id || !this.leftHand)) this.stopGrip(F.stop); return; }
    const g = this.models[id].group, k = PART[id].kind, two = twoHanded(id), side = this.leftHand === id && !two ? -1 : 1, level = two || id === 'compass', yq = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.yaw), q = level ? yq : this.cam.quaternion.clone(), B = this.box(id), size = B.getSize(V()), most = Math.max(size.x, size.y, size.z);
    const turn = id === 'flashlight' ? 0 : k === 'scope' ? 1.2 : k === 'weight' ? 0.4 : k === 'eyepiece' || k === 'barlow' ? 0.3 : k === 'base' || k === 'head' ? 0 : 0.35, tq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(id === 'compass' ? 0.62 : k === 'mask' ? 0.2 : k === 'eyepiece' ? 0.3 : k === 'filter' ? 1.1 : id === 'flashlight' ? 0.03 : k === 'base' ? 0 : 0.05, turn * side, 0, 'YXZ')));
    // the part's own box, turned the way you hold it
    const R = new THREE.Matrix4().makeRotationFromQuaternion(q.clone().invert().multiply(tq)), H = B.clone().applyMatrix4(R), c = H.getCenter(V()), h = H.getSize(V()).multiplyScalar(0.5);
    const at = k === 'base' ? V(0.02, id === 'dobBase' ? -0.6 : -0.61, id === 'dobBase' ? -0.92 : -0.71) : k === 'weight' ? V(two ? 0.02 : side * 0.19, two ? -0.285 : -0.198, two ? -0.51 : -0.475) : k === 'scope' && two ? V(0.03, -0.29, -0.47 - h.z * 0.6) : two ? V(0.03, k === 'head' ? -0.4 : -0.3 - h.y * 0.35, -0.6 - h.z * 0.75) : id === 'compass' ? V(side * 0.09, -0.19, -0.4) : id === 'flashlight' ? V(side * 0.19, -0.17, -0.42) : most < 0.2 ? V(side * 0.15, -0.135, -0.42) : V(side * 0.24, -0.25, -0.52 - h.z * 0.4), aim = level && !two ? this.cam.quaternion : q;
    // Leave space between the two hands when checking the time with a part in the right.
    if (side === 1 && !two && this.watchT > 0) at.x += 0.092;
    const w = at.applyQuaternion(aim).add(this.cam.position); w.y += Math.sin(this.bob * Math.PI * 2) * 0.006 * Math.min(1, this.vel.length()); const want = w.sub(c.clone().applyQuaternion(q)), hp = (this.heldPos[id] ??= want.clone()); const hand = side > 0 ? this.arms.right : this.arms.left;
    const lift = Math.max(hand.lifting(id), smooth((hp.distanceTo(this.cam.position) - 0.85) / 0.6));
    hp.lerp(want, 1 - Math.exp(-dt * lift * 19));
    if (hp.distanceTo(want) > 2) hp.copy(want);
    g.position.copy(hp); g.quaternion.slerp(tq, 1 - Math.exp(-dt * lift * 16)); g.scale.setScalar(1); g.updateMatrixWorld(true); if (id === 'compass') this.models[id].extra.dial.rotation.y = -SITE.magnetic * DEG - this.yaw - turn * side + Math.sin(this.time * 1.7) * 0.012 * (1 + this.vel.length());
    const mid = c.clone().applyQuaternion(q).add(hp), put = (s: number, local: THREE.Vector3, e: THREE.Euler, palm: THREE.Vector3, pose: Pose) => { const hq = q.clone().multiply(new THREE.Quaternion().setFromEuler(e)); this.grips[s > 0 ? 'right' : 'left'] = { p: mid.clone().add(local.applyQuaternion(q)).sub(palm.applyQuaternion(hq)), q: hq, pose }; };
    // Attach the contact point and hand axes to the moving part, including during pickup.
    const grip = (s: number, at: THREE.Vector3, rot: THREE.Euler, palm: THREE.Vector3, pose: Pose) => {
      const hand = g.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(rot));
      this.grips[s > 0 ? 'right' : 'left'] = { p: at.applyMatrix4(g.matrixWorld).sub(palm.applyQuaternion(hand)), q: hand, pose };
    };
    if (k === 'eyepiece' || k === 'barlow') {
      const eye = EYEPIECES[id as EyepieceId], radius = eye?.r ?? 0.02;
      grip(side, V(0, eye ? eye.h * 0.45 : c.y, 0), new THREE.Euler(0, side * 0.43, -side * Math.PI / 2, 'YXZ'),
        V(0, -radius - 0.01, -0.081), radius > 0.024 ? 'wide' : 'barrel');
    } else if (k === 'weight') {
      const half = two ? 0.035 : 0.025;
      for (const s of two ? [-1, 1] : [side]) grip(s, V(two ? s * 0.058 : 0, -half, 0), new THREE.Euler(0, s * 0.14, -s * (two ? 2.95 : 3.12), 'YXZ'), V(0, -0.017, -0.08), 'support');
    } else if (two && k === 'base' && id !== 'dobBase') {
      const heavy = id === 'heavyTripod', r = heavy ? 0.19 : 0.15;
      for (const s of [-1, 1]) grip(s, V(s * r * 0.866, heavy ? 0.625 : 0.67, r / 2),
        new THREE.Euler(0.29, s * 0.55, -s * 1.06, 'YXZ'), V(0, heavy ? -0.047 : -0.04, -0.085), 'grip');
    } else if (two && k === 'scope') {
      const tube = SCOPES[id as ScopeId];
      for (const s of [-1, 1]) grip(s, V(-tube.r * 0.65, (this.models[id].extra.front?.position.y ?? c.y) - tube.r * 0.76, s * Math.min(tube.len * 0.36, 0.23)),
        new THREE.Euler(0.61, -1.35 + s * 0.2, -s * 3.05, 'YXZ'), V(0, -0.015, -0.081), 'support');
    } else if (two) for (const s of [-1, 1]) put(s, V(s * Math.min(h.x * 0.8, 0.27), -h.y * 0.5, Math.min(h.z * 0.4, 0.1)), new THREE.Euler(0.35, s * 0.25, -s * 2.3, 'YXZ'), V(0, -0.02, -0.075), 'flat');
    else if (id === 'compass') put(side, V(0, -0.012, 0.015), new THREE.Euler(0.62, side * 0.2, Math.PI, 'YXZ'), V(0, -0.016, -0.075), 'flat'); else if (id === 'flashlight') grip(side, V(0, 0, 0.008), new THREE.Euler(0, side * 1.38, -side * 2.93, 'YXZ'), V(0, -0.027, -0.08), 'barrel');
    else if (most < 0.2 && h.x < 0.04) put(side, V(0, 0, 0), new THREE.Euler(0.3, side * 0.35, -side * 1.4, 'YXZ'), V(0, -(0.012 + h.x), -0.084), h.x < 0.022 ? 'pinch' : 'grip'); else put(side, V(0, -h.y * 0.92, Math.min(h.z * 0.4, 0.08)), new THREE.Euler(0.3, side * 0.2, -side * 2.75, 'YXZ'), V(0, -0.016, -0.07), 'flat');
  }
  /** Puts your body under your head and your arms on your shoulders. */
  private join(dt: number) {
    const B = this.body, A = this.arms, m = this.mode, on = !this.optical && m !== 'title' && !(m === 'chair' && this.chairAt.lie); B.group.visible = on; if (!on) return; const c = this.cam, rx = V(1, 0, 0).applyQuaternion(c.quaternion), yaw = Math.atan2(-rx.z, rx.x), f = V(0, 0, -1).applyQuaternion(c.quaternion);
    B.update(dt, c.position, yaw, Math.asin(clamp(f.y, -1, 1)), this.yard.ground(this.pos.x, this.pos.z), m === 'chair' ? this.chairAt.seat : 0); const need = V(); c.updateMatrixWorld();
    // Blend a little recorded swing back in when looking down at your feet.
    const held = 1 - 0.14 * smooth((-this.pitch - 0.78) / 0.65);
    for (const a of [A.left, A.right]) { const hand = a.pos.clone().applyQuaternion(c.quaternion).add(c.position), task = Math.max(a.busy, held * (1 - a.off)), over = B.arm({ side: a.side, hand, quat: c.quaternion.clone().multiply(a.quat), task, fingers: a.fingers, wrist: a.wrist, out: a.out }, a.busy); if (over > 0.01 && a.busy > 0.5) need.add(hand.sub(c.position).setY(0).normalize().multiplyScalar(over)); } // reach further by leaning
    B.lean.lerp(need.clampLength(0, 0.135), 1 - Math.exp(-dt * 8));
  }
  /** Your left hand takes the stop off the end of the bar, and puts it back. */
  private stopGrip(s: THREE.Object3D) { s.updateWorldMatrix(true, false); const p = R_at(s), q = this.cam.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.55, -0.5, 1.2, 'YXZ'))); this.grips.left = { p: p.sub(V(0.012, -0.045, -0.115).applyQuaternion(q)), q, pose: 'pinch' }; }
  /** Moves your arms to whatever they are doing: carrying, reaching, reading the watch, or nothing. */
  private yaw0 = 0; private pitch0 = 0; private armGo = 0; private armHeight = 1.58; private armDip = 0; private lag = new THREE.Vector2();
  private lead = new Lead();
  /** The controller's cable: loose while you carry it, and running to the socket once it is plugged in. */
  private plugLead() {
    const R = this.rig, L = this.lead.mesh, M = this.pad.model, on = R.controller && !!R.head; M.tail.visible = !on; L.visible = on; if (!on) return; const az = this.models[R.head].extra.az as THREE.Object3D, z = R.head === 'heavyEq' ? 1.42 : 1; if (this.mode !== 'pad') this.pad.hang(az); if (L.parent !== this.scene) this.scene.add(L);
    M.group.updateWorldMatrix(true, false); const q = new THREE.Quaternion(), a = V(0, 0, 0.084).applyMatrix4(M.group.matrixWorld), da = V(0, 0, 1).applyQuaternion(M.group.getWorldQuaternion(q)), b = V(PORT.x * z, PORT.y * z, (PORT.z + 0.002) * z).applyMatrix4(az.matrixWorld), db = V(0, 0, 1).applyQuaternion(az.getWorldQuaternion(q)); this.lead.set(a, da, b, db);
  }
  private padFinger = V(0.018, 0.033, 0.015);
  private knobAngle = 0;
  private minute = 0; private hands(dt: number) {
    const A = this.arms, inv = this.cam.quaternion.clone().invert(), local = (p: THREE.Vector3) => p.clone().sub(this.cam.position).applyQuaternion(inv), aiming = this.mode === 'aim', show = ['walk', 'pad', 'grab', 'aim', 'tilt', 'balance', 'level'].includes(this.mode); A.heading(aiming ? this.rig.polarAz : this.yaw); const P = this.pad.model.group, G = this.grips;
    this.plugLead(); this.pad.draw(); const mn = Math.floor(this.sky.eph.ms / 60000); if (mn !== this.minute) { this.minute = mn; { const [h, q] = localTime(this.sky.eph.ms).split(':').map(Number); this.yard.house.things.setClock(h + q / 60); this.countdown(); } A.time(localTime(this.sky.eph.ms), localDate(this.sky.eph.ms).split(' ').slice(0, 2).map((x, i) => i ? x.slice(0, 3) : x).join(' ')); } if (this.watchT > 0) this.watchT -= dt; if (this.reach && (this.reach.t -= dt) <= 0) this.reach = null;
    const carryHand = (side: 1 | -1) => {
      const arm = side > 0 ? A.right : A.left, id = side > 0 ? this.rightHand : this.leftHand;
      const grip = side > 0 ? G.right : G.left;
      const stop = side < 0 && this.fitting?.stop && (!id || id === this.fitting.id);
      if ((!id && !stop) || !grip) return false;
      arm.aim(stop ? 'stop' : id, dt, local(grip.p), inv.clone().multiply(grip.q), grip.pose);
      return true;
    };
    const lower = (side: 1 | -1) => { if (!carryHand(side)) (side > 0 ? A.right : A.left).aim('off', dt); };
    if (!show && !(this.mode === 'chair' && this.watchT > 0)) { lower(-1); lower(1); return; }
    if (this.mode === 'pad') {
      const up = this.keys.has('KeyW') || this.keys.has('ArrowUp'), down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
      const enter = this.keys.has('KeyE') || this.keys.has('Enter');
      this.padFinger.lerp(up || down || enter ? V(0, 0.022, enter ? -0.028 : up ? -0.012 : 0.022) : V(0.018, 0.033, 0.015), 1 - Math.exp(-dt * 26));
      if (P.parent !== this.cam) this.cam.attach(P); const k = 1 - Math.exp(-dt * 9), tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, 0, 0)); P.position.lerp(V(0, -0.045, -0.27), k); P.quaternion.slerp(tq, k);
      const support = this.leftHand ? 1 : -1;
      for (const side of [-1, 1] as const) {
        if (carryHand(side)) continue;
        const holding = side === support;
        const rotation = holding ? new THREE.Euler(0, side * 0.5, Math.PI) : new THREE.Euler(-0.5, 0.55, 0.1);
        const q = P.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(rotation));
        const at = holding ? V(0, -0.02, 0.035) : this.padFinger.clone();
        const palm = holding ? V(0, -0.016, -0.06) : V(-0.021, -0.014, -0.157);
        const p = P.position.clone().add(at.applyQuaternion(P.quaternion)).sub(palm.applyQuaternion(q));
        (side > 0 ? A.right : A.left).aim('pad', dt, p, q, holding ? 'flat' : 'point');
      }
      return;
    }
    // empty hands stay in view: they swing as you walk, and lag a little as you turn
    { const v = Math.min(1.6, Math.hypot(this.vel.x, this.vel.z) / 2.1), go = this.mode === 'walk' ? v : 0, e = 1 - Math.exp(-dt * 9), turn = clamp((this.yaw - this.yaw0) / Math.max(dt, 0.004), -4, 4), tilt = clamp((this.pitch - this.pitch0) / Math.max(dt, 0.004), -4, 4); this.yaw0 = this.yaw; this.pitch0 = this.pitch; this.armGo += (go - this.armGo) * e; this.lag.x += (turn - this.lag.x) * e; this.lag.y += (tilt - this.lag.y) * e; }
    const dh = clamp(this.eyeH - this.armHeight, -0.06, 0.06);
    this.armHeight = this.eyeH;
    this.armDip += (clamp(-dh / Math.max(dt, 0.004), -2, 2) * 0.016 - this.armDip) * (1 - Math.exp(-dt * 12));
    const rest = (arm: typeof A.left, s: 1 | -1) => {
      const g = this.armGo, run = smooth((g - 1) / 0.55), low = smooth((1.5 - this.eyeH) / 0.6);
      const phase = this.bob * Math.PI, swing = s * Math.sin(phase), lift = g * (0.009 * Math.cos(phase * 2 - 0.6) + swing * 0.012);
      const breath = Math.sin(this.time * 1.65 + s * 0.55), forward = clamp(this.pitch - 0.25, 0, 0.2);
      const x = s * (0.279 - 0.043 * run - 0.018 * g * swing) - 0.016 + this.lag.x * 0.012;
      const y = -0.163 + 0.01 * s + 0.003 * breath + lift + this.armDip - this.lag.y * 0.009 + 0.017 * low + 0.008 * run;
      const z = -0.37 + 0.015 * s - 0.024 * g * swing + 0.004 * breath;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.193 + 0.034 * s + 0.11 * g * swing + 0.17 * run, s * (0.315 + 0.055 * s + 0.31 * run) + 0.03 * this.lag.x, -s * (0.48 + 0.06 * s + 0.08 * run + 0.07 * swing * g), 'YXZ'));
      arm.aim('rest', dt, V(x, y - 0.23 * forward, z), q, 'loose', 0.32, 0.93 * run + 0.027 * g * (1 + swing));
    };
    if (aiming || this.mode === 'tilt' || this.mode === 'level') {
      const input = this.axis2();
      this.knobAngle += dt * 6 * (aiming ? input.x : this.mode === 'level' ? input.x || input.y : input.y);
    } else this.knobAngle = 0;
    const Rg = this.rig;
    const touch = (s: 1 | -1, w: THREE.Vector3, pose: Pose, roll: number, palm: THREE.Vector3) => {
      const p = local(w), from = V(s * 0.2, -0.36, 0.05);
      const hq = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), p.clone().sub(from).normalize());
      hq.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -s * roll + 0.36 * Math.sin(this.knobAngle))));
      const key = this.mode === 'balance' ? 'balance' + this.slideSel : this.mode;
      (s > 0 ? A.right : A.left).aim(key, dt, p.sub(palm.applyQuaternion(hq)), hq, pose, 0.3);
    };
    if (this.mode === 'level') {
      // The leg locks sit 56% of the way down each sloping tube (buildTripod).
      const base = this.models[Rg.base], heavy = Rg.base === 'heavyTripod', input = this.axis2();
      for (const side of [-1, 1] as const) {
        if (carryHand(side)) continue;
        const arm = side > 0 ? A.right : A.left;
        if (!base || !input.lengthSq() || (input.x && Math.sign(input.x) !== side)) { arm.aim('off', dt); continue; }
        const radial = V(side * Math.sqrt(0.75), 0, 0.5);
        const top = radial.clone().multiplyScalar((heavy ? 0.13 : 0.1) * 0.86).setY(heavy ? 0.735 : 0.775);
        const d = radial.multiplyScalar(heavy ? 0.62 : 0.54).setY(0.03).sub(top);
        const out = V(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
        const lock = top.addScaledVector(d, 0.56).addScaledVector(out, heavy ? 0.068 : 0.0595);
        touch(side, lock.applyMatrix4(base.group.matrixWorld), 'knob', 1.05, V(-side * 0.015, -0.033, -0.106));
      }
      return;
    }
    if (this.mode === 'grab' && Rg.scope && !this.carried.length) { const b = this.box(Rg.scope), m = this.models[Rg.scope].group.matrixWorld, r = SCOPES[Rg.scope].aperture / 2000 + 0.02, y = this.tubeAxis(); for (const s of [-1, 1] as const) touch(s, V(s * r, y, b.max.z * 0.62).applyMatrix4(m), 'flat', 1.35, V(0, -0.022, -0.09)); return; }
    const free = this.rightHand ? (this.leftHand ? 0 : -1) : 1;
    if (this.mode === 'balance' && Rg.nodes) {
      const id = this.slideSel, tube = id === Rg.scope, g = this.models[id]?.group;
      const side = this.carried.length ? free : tube ? 1 : -1;
      if (g && side && Rg.parts().includes(id)) {
        const centre = tube ? V(0, this.tubeAxis(), 0.05).applyMatrix4(g.matrixWorld) : R_at(g);
        const radius = tube ? SCOPES[Rg.scope as ScopeId].r : PART[id].mass > 6 ? 0.088 : 0.062;
        const near = this.cam.position.clone().sub(centre).setY(0).normalize();
        const contact = centre.addScaledVector(near, radius * 0.72).add(V(0, radius * 0.71, 0));
        touch(side, contact, 'clamp', 0.38, V(0, -0.02, -0.094));
        lower(side === 1 ? -1 : 1);
      } else { lower(1); lower(-1); }
      return;
    }
    let used = 0;
    if (this.screw && Rg.nodes?.screws.length) {
      const u = this.screw.t * 4 % 1, way = this.screw.to ? 1 : -1;
      touch(1, this.screwAt(this.screw.i).add(V(0, 0.02, 0)), 'knob', 0.9 + (u < 0.7 ? u / 0.7 : (1 - u) / 0.3) * 0.9 * way, V(-0.02, -0.04, -0.13)); A.left.aim('off', dt); return;
    }
    if ((this.mode === 'tilt' || aiming) && Rg.nodes && free) {
      const z = Rg.head === 'heavyEq' ? 1.42 : 1, az = this.models[Rg.head].extra.az.matrixWorld;
      const bolt = aiming ? V(free * 0.088, 0.045, -0.066) : V(0.004, 0.054, -0.106);
      const pinch = aiming ? V(-free * 0.012, -0.035, -0.108) : V(-free * 0.018, -0.033, -0.102);
      touch(free, bolt.multiplyScalar(z).applyMatrix4(az), 'knob', aiming ? 1.18 : 0.73, pinch);
      if (!aiming) { lower(free === 1 ? -1 : 1); return; }
      used = free;
    }
    if (this.laser && this.pen.visible && free && !used) { const lp = local(this.pen.position), lq = inv.clone().multiply(this.pen.quaternion), hq = lq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, free * 0.1, -free * 0.8, 'YXZ'))); (free > 0 ? A.right : A.left).aim('laser', dt, lp.add(V(0, 0, 0.012).applyQuaternion(lq)).sub(V(-free * 0.004, -0.026, -0.094).applyQuaternion(hq)), hq, 'pinch'); used = free; }
    if (this.reach && free && !used) {
      const push = this.reach.pose === 'flat', p = local(this.reach.p);
      const house = this.yard.house;
      if (push && this.reach.p.distanceTo(house.doorPos) < 0.06) {
        // Follow the moving edge of the door on the free hand's side.
        const right = V(1, 0, 0).applyQuaternion(this.cam.quaternion);
        const leaf = house.doorLines[right.x * free > 0 ? 1 : 0];
        const edge = V(lerp(leaf.x0, leaf.x1, 0.86), house.doorPos.y + 0.1, lerp(leaf.z0, leaf.z1, 0.86));
        p.lerp(local(edge), smooth((0.42 - this.reach.t) / 0.23));
      }
      p.clampLength(0, 0.68);
      const hq = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), p.clone().sub(V(free * 0.22, -0.34, 0)).normalize());
      if (push) hq.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.88, 0, 0)));
      const palm = push ? V(0, -0.018, -0.08) : V(-free * 0.021, -0.014, -0.157);
      (free > 0 ? A.right : A.left).aim('reach', dt, p.sub(palm.applyQuaternion(hq)), hq, this.reach.pose, 0.17);
      used = free;
    }
    if (used <= 0 && !carryHand(1)) {
      if (this.watchT > 0 && !this.leftHand) A.right.aim('off', dt);
      else rest(A.right, 1);
    }
    if (used >= 0 && !carryHand(-1)) {
      if (aiming || this.watchT > 0) {
        const p = aiming ? V(-0.146, -0.055, -0.305) : V(0.025, -0.025, -0.287);
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(aiming ? 1.2 : 1.25, -Math.PI / 2 + 0.12, 0));
        A.left.aim(aiming ? 'compassCheck' : 'watch', dt, p, q, 'read', 0.39, 0, 0.39);
      } else rest(A.left, -1);
    }
  }

  // ---- knocks and falls ---------------------------------------------------------------------------
  private uprightRoot() { const g = this.rig.root; g.position.set(0, 0.035, 0); g.quaternion.identity(); g.updateMatrixWorld(true); }
  /** The tube or the weights have swung into the tripod. */
  private slam(v: number) {
    const R = this.rig; this.sound.slam(v * 1.2); this.shake = Math.max(this.shake, v * 0.6); if (v < 0.8 || !R.scope) return; const k = clamp(v / 2.5, 0.3, 1), r = () => (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5) * k * DEG;
    if (R.finder) { R.finderX += r(); R.finderY += r(); this.progress.finderAligned = R.finderTrue; } this.knockMirrors(R.scope, 2.2 + v * 1.4); this.say(R.raTorque() > 0 ? 'The telescope hit the tripod' : 'The weights hit the tripod', 4); this.onChange();
  }
  /** You walked into something that can move. Running into it is what knocks it over. */
  private bump(what: string, dir: THREE.Vector3, speed: number) {
    if (this.knockT > 0) return; this.knockT = 0.7; const R = this.rig, hard = speed > 2.7; if (!hard && speed < 1.3) { this.knockT = 0.25; return; } const J = dir.clone().multiplyScalar(speed * 12);
    if (what !== 'rig') { this.sound.bump(PART[what].mass); if (!hard && !this.phys.loose.has(what)) return; if (!this.phys.loose.has(what)) this.phys.add(what, this.models[what].group, PART[what].mass); const c = V().setFromMatrixPosition(this.models[what].group.matrixWorld); this.phys.push(what, J, c.setY(this.pos.y + 0.75)); return; }
    this.shake = 1; this.sound.bump(25); this.goto = null; this.pad.goal = null;
    if (hard && this.phys.ready) { this.topple(J); return; }
    const r = () => Math.random() * 2 - 1; if (this.rig.base !== 'dobBase') { R.tiltX += r() * 0.12 * DEG; R.tiltZ += r() * 0.12 * DEG; } if (R.equatorial) { R.polarAz += r() * 0.35 * DEG; R.polarAlt += r() * 0.12 * DEG; } R.pose(); if (R.equatorial && this.progress.polarDone && R.polarError() > 0.25 * DEG) { this.progress.polarDone = false; this.pad.reset(); this.say('You bumped the mount'); this.onChange(); }
  }
  topple(J: THREE.Vector3) {
    const R = this.rig, root = R.root; R.pose(); const inv = root.matrixWorld.clone().invert(), all = R.parts().map((p) => this.models[p].group);
    this.phys.addAssembly('rig', root, R.parts().map((p) => ({ pts: outline(this.models[p].group, inv, new Set(all.filter((g) => g !== this.models[p].group))), mass: PART[p].mass }))); this.phys.push('rig', J, V(0, R.base === 'dobBase' ? 0.8 : 1.0, 0)); this.tip = 0.001; this.hover = null;
  }
  private physics(dt: number) {
    this.knockT = Math.max(0, this.knockT - dt); if (this.paused) return; this.phys.step(dt, this.pos); const R = this.rig;
    for (const [id, l] of this.phys.loose) if (id !== 'rig' && (l.group.position.y < -0.6 || Math.abs(l.group.position.x) > 30 || Math.abs(l.group.position.z) > 30)) this.putHome(id, true);
    if (!this.tip) return; this.tip += dt; const lean = V(0, 1, 0).applyQuaternion(R.root.quaternion).angleTo(V(0, 1, 0)) / DEG;
    if (lean > 66 || (lean > 40 && this.tipHit > 1.2)) return this.breakUp(); if (this.tip > 0.7 && this.phys.speed('rig') < 0.06 && lean < 9) { const f = V(0, 0, -1).applyQuaternion(R.root.quaternion), yaw = Math.atan2(-f.x, -f.z); this.phys.remove('rig'); this.uprightRoot(); this.tip = 0; const r = () => Math.random() * 2 - 1; if (R.base !== 'dobBase') { R.tiltX += r() * 0.6 * DEG; R.tiltZ += r() * 0.6 * DEG; } if (R.equatorial) R.polarAz += yaw + r() * DEG; this.progress.polarDone = false; this.pad.reset(); R.pose(); this.say(R.equatorial ? 'It nearly went over' : 'It nearly went over', 4); this.onChange(); } else if (this.tip > 7) this.breakUp(); this.tipHit = 0;
  }
  private tipHit = 0;
  /** The telescope has hit the ground: every part comes loose where it is. */
  private breakUp() {
    const R = this.rig, m = this.phys.velocity('rig'), ids = [...R.parts()].reverse(), at = new Map(ids.map((i) => { this.models[i].group.updateMatrixWorld(true); return [i, this.models[i].group.matrixWorld.clone()]; })); this.phys.remove('rig'); this.tip = 0; this.pad.reset(); this.uprightRoot(); if (this.mode !== 'walk' && this.mode !== 'title') this.leave();
    for (const id of ids) if (R.parts().includes(id)) R.detach(id); R.swing = R.dswing = this.swingV = this.dswingV = 0; const rnd = () => (Math.random() - 0.5) * 0.7;
    for (const id of ids) { const g = this.models[id].group, w = at.get(id)!; this.scene.add(g); w.decompose(g.position, g.quaternion, V()); g.scale.setScalar(1); g.updateMatrixWorld(true); const v = m ? m.v.clone().add(m.w.clone().cross(g.position.clone().sub(m.com)).multiplyScalar(0.7)) : V(); this.phys.add(id, g, PART[id].mass, v.add(V(rnd(), 0.2, rnd())), m?.w.clone().multiplyScalar(0.6).add(V(rnd(), rnd(), rnd()))); if (PART[id].kind === 'scope') this.knockMirrors(id as ScopeId, 4); }
    this.sound.flop(); this.progress.polarDone = false; this.say('The telescope fell over', 5); this.onChange();
  }
  /** A hard knock moves a mirror telescope's mirrors out of line. Lenses and the Maksutov hold still. */
  private knockMirrors(id: ScopeId, speed: number) { const s = SCOPES[id]; if (!s.obstruction || id === 'mak' || speed < 2.4) return; const a = Math.random() * 6.28, k = clamp((speed - 1.2) / 4, 0.3, 0.9); this.rig.collimation[id] = { x: Math.cos(a) * k, y: Math.sin(a) * k }; }
  private landed(h: { id: string; mass: number; speed: number; pos: THREE.Vector3 }) { if (h.id === 'rig') this.tipHit = Math.max(this.tipHit, h.speed); else if (PART[h.id].kind === 'scope') this.knockMirrors(h.id as ScopeId, h.speed); this.sound.impact(h.id !== 'rig' && ['eyepiece', 'diagonal', 'finder', 'barlow', 'filter'].includes(PART[h.id].kind) ? 'glass' : h.id !== 'rig' && PART[h.id].kind === 'tool' ? 'plastic' : 'metal', h.mass, h.speed, this.surface(h.pos.x, h.pos.z), h.pos); }
  /** The green laser pen. It points where you look, or at your target once you have chosen one. */
  private pointer(dt: number) {
    const m = this.mode, on = this.laser && m !== 'eyepiece' && m !== 'polar' && m !== 'title' && m !== 'pad'; this.beam.visible = on; const inHand = on && m !== 'finder' && !(this.rightHand && this.leftHand); this.pen.visible = inHand; if (!on) return; const look = V(0, 0, -1).applyQuaternion(this.cam.quaternion), t = this.target && this.settings.help !== 'purist' ? this.targetDir(this.target) : null, d = t && t.y > 0.03 ? t : look; this.beamDir.lerp(d, 1 - Math.exp(-dt * (d === look ? 30 : 6))).normalize();
    const q = m === 'finder' ? V(0.7, 1.1, 0.8) : V(this.rightHand ? -0.17 : 0.17, -0.16, -0.42).applyQuaternion(this.cam.quaternion).add(this.cam.position); this.beam.quaternion.setFromUnitVectors(V(0, 1, 0), this.beamDir); this.pen.position.copy(q); this.pen.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), this.beamDir, V(0, 1, 0))); this.beam.position.copy(q).addScaledVector(this.beamDir, 0.068);
  }

  /** How much the lamps around you spoil your night vision, 0..1. It depends on which are on and how near they are. */
  private glare(room: string | null) {
    const on = this.yard.now, p = this.pos, near = (x: number, z: number, r: number) => 1 / (1 + ((p.x - x) ** 2 + (p.z - z) ** 2) / (r * r)), wall = near(clamp(p.x, -6, 5), -10, 7); if (this.yard.inShed(p.x, p.z)) return 0;
    if (room) { const T = this.yard.house.things; return Math.max(room === 'kitchen' ? T.fridge * 0.8 : 0, room === 'den' && T.screen ? 0.55 : 0); } return on.flood + on.strings * (0.35 + 0.65 * near(0, -3, 7)) + (on.porch * 0.95 + on.living * 0.55 * this.yard.through('living') + on.kitchen * 0.45 * this.yard.through('kitchen') + (on.den * this.yard.through('den') + on.bed * this.yard.through('bed') + on.bath) * 0.12) * wall + on.lamp * 0.6 * near(6, 0, 4);
  }
  /** Sounds and shadows for the things you can use in the house. */
  private house() { const T = this.yard.house.things; T.onNoise = (n, at) => this.sound.thing(n, at); T.viewer.show = (on) => this.body.seen(on); T.onMove = () => { this.envT = Math.max(this.envT, 0.4); }; T.list.forEach((t) => t.objs.forEach((g) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.geometry as any).computeBoundsTree?.(); }))); }
  /** Night vision, headlamp and the neighbour's floodlight. */
  private eyes(dt: number) {
    const Y = this.yard, title = this.mode === 'title', room = Y.house.roomAt(this.pos.x, this.pos.z), inside = !title && !this.optical && ((Y.shed === 2 && Y.inShed(this.pos.x, this.pos.z)) || (!!room && (Y.on[room] === 1 || (room === 'living' && Y.on.kitchen === 1) || (room === 'kitchen' && Y.on.living === 1)))), white = this.headlamp === 2 || inside;
    // Bright light undoes night vision within a second or two. It comes back slowly and evenly, over about a minute, and nothing on screen marks the change.
    { const on = room ? Math.max(Y.on[room], room === 'living' ? Y.on.kitchen * 0.4 : room === 'kitchen' ? Y.on.living * 0.4 : 0) : 0; this.indoor.intensity += ((title ? 0 : on * 5.5) - this.indoor.intensity) * (1 - Math.exp(-dt * 10)); this.indoor.position.set(this.pos.x + Math.sin(this.yaw) * 0.25 + 0.5, 2.75, this.pos.z + Math.cos(this.yaw) * 0.25); }
    const glare = clamp(this.glare(room) + (white ? 1 : 0)), goal = title ? 0.75 : clamp(1 - glare); this.brightT = white ? this.brightT + dt : 0;
    if (goal > this.adapt) this.adapt = Math.min(goal, this.adapt + dt / 55); else this.adapt += (goal - this.adapt) * (1 - Math.exp(-dt * 0.9)); this.progress.adapted = this.adapt; const lit = Y.litNames; this.progress.lit = lit; this.progress.lightsOut = !lit.length; this.torch.intensity += ((this.headlamp === 2 ? 34 : this.headlamp === 1 ? 5 : 0) - this.torch.intensity) * (1 - Math.exp(-dt * 20));
    { const on = this.flash && this.carried.includes('flashlight'), g = this.models.flashlight.group; this.red.intensity = on ? 9 : 0; (g.children[1] as THREE.Mesh).material = on ? mats().redGlow : this.models.flashlight.extra.off ??= (g.children[1] as THREE.Mesh).material; if (on) { const d = V(0, 0, -1).applyQuaternion(g.quaternion); this.red.position.copy(g.position).addScaledVector(d, 0.09); this.red.target.position.copy(g.position).addScaledVector(d, 3); this.red.target.updateMatrixWorld(); } }
    if (!title && !this.paused && this.lesson.id !== 'first') { this.neighbourT -= dt; if (this.neighbourT < 0 && !this.neighbourOn) { this.neighbourOn = 7; Y.on.flood = 1; this.sound.thunk(); } if (this.neighbourOn > 0 && (this.neighbourOn -= dt) <= 0) { this.neighbourOn = 0; Y.on.flood = 0; this.sound.click(); this.neighbourT = 240 + Math.random() * 260; } } this.owlT -= dt; if (this.owlT < 0) { this.sound.owl(); this.owlT = 80 + Math.random() * 160; }
  }
private nakedView() { const a = this.adapt, L = this.sky.light, eye = this.pipe.h / 900; return { ...NAKED, pxPerRad: this.pipe.h / 2 / Math.tan(this.cam.fov * DEG / 2), limit: L.faintest + 0.25 - (1 - a) * 2.6, starGain: 0.072 * againstSky(L.sqm), gamma: 0.67, sky: 1, milky: 2.0 * (0.25 + 0.75 * a), deep: 0.3 + 0.7 * a, psf: 0.52 * eye, halo: 0.9 * eye, moon: 8 }; }

  private stoodX = 0;
  private camera(dt: number) {
    const c = this.cam, R = this.rig, m = this.mode; let p = V(), q = new THREE.Quaternion(), fov = 62; const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'), lookAt = (a: THREE.Vector3, b: THREE.Vector3, up = V(0, 1, 0)) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(a, b, up));
    if (m === 'title') { const a = 0.55 + Math.sin(this.time * 0.035) * 0.35; p.set(Math.sin(a) * 2.9, 0.95, Math.cos(a) * 2.9 - 5.4 + 5.2); p = V(Math.sin(a) * 1.5 + 0.5, 0.72, -2.5 + Math.cos(a) * 0.4); q = lookAt(p, V(1.0, 1.72, 0.2)); fov = 58; }
    else if (m === 'level') { const v = R.base ? (this.models[R.base].extra.view as THREE.Object3D) : null; if (v) { p.setFromMatrixPosition(v.matrixWorld); const b = this.models[R.base].extra.bubble as THREE.Object3D, bp = V(); v.parent!.localToWorld(bp.set(0, b.position.y, v.position.z - 0.05)); q = lookAt(p, bp, V(0, 0, -1)); } fov = 50; }
    else if (m === 'aim' && R.nodes) { const s = this.station('aim')!; this.pos.x = s.p.x; this.pos.z = s.p.z; p.set(s.p.x, this.pos.y + 1.6, s.p.z); q = lookAt(p, s.look.clone().add(V(0, 0.02, 0))); this.yaw = R.polarAz; this.pitch = -0.4; fov = 56; }
    else if (m === 'tilt' && R.nodes) { const n = R.nodes, h = V().setFromMatrixPosition(n.alt.matrixWorld), z = R.head === 'heavyEq' ? 1.4 : 1, yq = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), R.polarAz); p.copy(h).add(V(0.56 * z, 0.13 * z, 0.05 * z).applyQuaternion(yq)); q = lookAt(p, h.clone().add(V(0.06 * z, 0.0, 0).applyQuaternion(yq))); fov = 34; }
    else if (m === 'balance') { const k = R.head === 'heavyEq' ? 1.2 : 1, g = this.models[this.slideSel]?.group, x = g ? R_at(g).x : 0; this.stoodX += (clamp(x * 0.8, -0.5, 0.5) - this.stoodX) * (1 - Math.exp(-dt * 3.5)); p.set(this.stoodX, 1.56, 0.7 * k); this.pos.x = p.x; this.pos.z = p.z + 0.1; q = lookAt(p, V(this.stoodX * 0.7, 1.08 * (k > 1 ? 1.08 : 1), 0)); fov = 66; }
    else if (this.optical) { const o = m === 'eyepiece' ? R.eyeFrame() : m === 'finder' ? (this.models[R.finder]?.extra.eye as THREE.Object3D) : R.nodes?.polar; if (o) { o.getWorldPosition(p); const d = m === 'eyepiece' ? V(0, -1, 0).transformDirection(o.matrixWorld) : m === 'finder' ? R.finderPointing()!.dir : R.polarAxis(); q = lookAt(p, p.clone().add(d), Math.abs(d.y) > 0.98 ? V(0, 0, -1) : V(0, 1, 0)); if (this.camT < 0.7) p.addScaledVector(d, -0.05); } }
    else { p.copy(this.pos); const sit = m === 'chair'; if (sit) p.set(this.chairAt.x, this.yard.ground(this.chairAt.x, this.chairAt.z), this.chairAt.z); this.eyeH += ((sit ? this.chairAt.seat - this.yard.ground(this.chairAt.x, this.chairAt.z) + (this.chairAt.lie ? 0.3 : this.chairAt.yaw === undefined ? 0.52 : 0.7) : this.crouch ? 0.86 : this.fitting && PART[this.fitting.id].kind !== 'base' ? clamp(this.models[this.fitting.id].group.getWorldPosition(V()).y + 0.52 - this.pos.y, 0.95, 1.58) : 1.58) - this.eyeH) * (1 - Math.exp(-dt * 6)); p.y += this.eyeH + Math.sin(this.bob * Math.PI * 2) * 0.013 * Math.min(1, this.vel.length() / 2); q.setFromEuler(e); fov = this.screw ? 40 : m === 'chair' && this.rmb ? 32 : this.rmb && m === 'walk' ? 22 : 62; }
    this.camT = Math.min(1, this.camT + dt / (this.optical ? 0.62 : 0.5)); const t = this.camT, s = t * t * (3 - 2 * t); if (t < 1) { p.lerpVectors(this.camFrom.p, p, s); q.slerpQuaternions(this.camFrom.q, q, s); }
    c.position.copy(p); c.quaternion.copy(q); c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 10)); c.aspect = this.pipe.w / this.pipe.h; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  /** The optical system you are looking through, from the parts actually fitted. */
  optic(): Optic | null {
    const R = this.rig, y = this.yard.stray, base = { seeing: this.seeing, stray: y * 0.8, adapted: clamp(this.adapt + 0.25 * (1 - y)), uhc: false, moonFilter: false, capped: false, bahtinov: false, focusError: 0, obstruction: 0, spikes: false };
    if (this.mode === 'polar') return { ...base, aperture: 50, focal: 180, power: 9, field: 6.5, apparent: 58, flip: 'invert' }; if (this.mode === 'finder' && R.finder) { const f = FINDERS[R.finder]; return { ...base, aperture: f.aperture * (f.power === 1 ? 1.15 : 1), focal: 200, power: f.power, field: f.field, apparent: f.apparent, flip: R.finder === 'finder850' ? 'invert' : 'none' }; } const s = R.spec; if (!s || !R.ready) return null;
    return { ...base, aperture: s.aperture, focal: s.focal, power: R.power, field: R.field, apparent: EYEPIECES[R.eyepiece as EyepieceId].afov, flip: s.flip, obstruction: s.obstruction, spikes: s.spikes, mirrors: R.mirrors, focusError: R.focusError, uhc: R.filter === 'uhcFilter', moonFilter: R.filter === 'moonFilter', dwell: this.dwell, capped: R.capOn, bahtinov: R.mask };
  }
  private dwell = 0; private out = 0; private frameN = 0; private stillN = 0;
  private draw(t: number) {
    // shadows only need redrawing at full rate while something other than the leaves is moving
    const busy = this.carried.length > 0 || this.phys.moving || this.tweens.length > 0 || !!this.goto || ['grab', 'balance', 'title'].includes(this.mode) || Math.abs(this.swingV) > 1e-3; this.frameN++; if (busy) this.stillN = 12; this.yard.house.doorMoving && (this.stillN = 12); if (this.stillN > 0 && this.frameN % 2 === 0) { this.stillN--; this.yard.touchShadows(); } if (busy || this.frameN % 5 === 0) this.r.shadowMap.needsUpdate = true;
    if (this.torch.intensity > 0.05) this.torch.shadow.needsUpdate = true;
    const P = this.pipe, R = this.rig; this.fade = Math.max(0, this.fade - 0.045); this.sky.chart.visible = this.settings.constellations && !this.optical; const through = this.optical && this.camT >= 0.72; if (this.optical && !through) this.fade = Math.max(this.fade, clamp((this.camT - 0.45) / 0.25));
    this.yard.grass.update(this.cam.position, this.settings.quality === 'low' ? 0.45 : 1);
    if (!through) { const amb = seen(this.sky.light.total) / EYE.base; const room = this.yard.house.roomAt(this.pos.x, this.pos.z), litRoom = room && this.mode !== 'title' && (this.yard.on[room] || (room === 'living' && this.yard.on.kitchen) || (room === 'kitchen' && this.yard.on.living)); this.expo += ((litRoom ? 1.35 : lerp(1.9, 2.5, this.adapt)) - this.expo) * (1 - Math.exp(-this.dt * 0.55)); P.exposure = this.expo; this.out += ((room ? 0 : 1) - this.out) * (1 - Math.exp(-this.dt * 0.6)); P.air = this.yard.glows(this.out); P.hazeDensity = 0.012 * this.out; P.haze.set(0.0045, 0.0065, 0.011).multiplyScalar(0.42 * Math.min(amb, 9)); P.purkinje = this.headlamp ? 0 : this.adapt * 0.8; P.fadeOut = this.fade; P.outline = this.mode === 'balance' && this.slideSel ? this.models[this.slideSel].group.children.slice(0, 1) : this.hover && this.settings.help !== 'purist' ? this.hover.objs : []; P.front = [this.body.group, ...this.carried.map((i) => this.models[i].group)]; this.sky.prepare(this.cam, this.nakedView(), P.w, P.h); { const T = this.yard.house.things; T.viewer.cam = this.cam; T.viewer.frame++; T.viewer.room = room; } P.render(this.scene, this.cam, t); this.yard.house.things.paintScreen(this.r.domElement, this.dt, room === 'den'); this.reticle.clear(); return; }
    const o = this.optic(), O = this.optics; if (!o) { this.leave(); return; } if (this.camT > 0.72 && this.camT < 0.78) this.fade = 1; const pt = this.mode === 'polar' ? (() => { const d = R.polarAxis(), e = V().setFromMatrixPosition(R.nodes!.polar!.matrixWorld); return { dir: d, up: V(0, 1, 0), eye: e }; })() : this.mode === 'finder' ? R.finderPointing()! : R.pointing()!; if (this.mode === 'finder') pt.up = Math.abs(pt.dir.y) > 0.985 ? pt.up : V(0, 1, 0);
    this.lean += ((this.rmb ? 3 : 1) - this.lean) * 0.14; O.lean = this.lean; O.fade = this.fade; if (this.mode === 'eyepiece' && !o.capped) O.drift.set(Math.sin(t * 0.61) * 0.05 + Math.sin(t * 1.7) * 0.018, Math.cos(t * 0.53) * 0.045); else O.drift.set(0, 0);
    if (this.shake > 0.01 && this.mode !== 'polar') { const a = this.shake * o.field * DEG * (R.simple ? 0.011 : 0.005); const r = pt.dir.clone().cross(pt.up); pt.dir.addScaledVector(r, Math.sin(t * 31) * a).addScaledVector(pt.up, Math.cos(t * 26) * a).normalize(); }
    O.aim(o, pt.eye.addScaledVector(pt.dir, 0.05), pt.dir, pt.up); const hide = [R.root, this.body.group, ...this.carried.map((i) => this.models[i].group)], was = hide.map((g) => g.visible); hide.forEach((g) => { g.visible = false; }); O.render(this.scene, this.sky, o, pt.dir, t); hide.forEach((g, i) => { g.visible = was[i]; });
    const a = 1 - this.fade; if (this.mode === 'polar') { const P0 = this.sky.eph.toWorld(POLARIS.clone()), rt = V(1, 0, 0), up = rt.clone().cross(POLE), k = O.ppr; this.reticle.polar(O.radius * 0.97, POLARIS_R(P0) * k, -P0.dot(rt) * k, -P0.dot(up) * k, a * 0.85, this.polarLit); } else if (this.mode === 'finder') { if (R.finder === 'finder850') this.reticle.cross(O.radius, a * 0.8); else if (R.finder === 'redDot') this.reticle.dot(a, O.ppr * 5 * DEG); else this.reticle.bullseye(O.ppr * DEG, a * 0.85, O.ppr * 5 * DEG); } else this.reticle.clear();
    this.dwell = clamp(this.dwell + (this.mode === 'eyepiece' && this.shake < 0.05 && this.slewV.length() < 0.02 && !this.goto ? this.dt / 18 : -this.dt / 2)); this.observe(o, pt.dir);
  }
  seenTonight: string[] = [];
  /** Writes an object in the Field Guide once you have held a decent view of it for a moment. */
  private observe(o: Optic, dir: THREE.Vector3) {
    if (this.mode !== 'eyepiece' || this.paused || o.capped || o.bahtinov) { this.logT = 0; return; } const blur = Math.abs(o.focusError) / (o.focal / o.aperture) / o.focal / DEG * 3600; let hit: Target | null = null, best = 1;
    for (const t of TARGETS) {
      // M42 and the Trapezium share the same low-power view.
      if (t.id === 'Trapezium' && o.power < 100) continue;
      const w = this.targetDir(t); if (w.y < 0.03) continue; const a = w.angleTo(dir) / DEG, lim = Math.max(o.field * 0.36, 0.02); if (a > lim || a / lim > best) continue; const m = t.body ? this.sky.eph.bodies.get(t.body)!.mag : t.mag, dim = ['galaxy', 'nebula', 'globular', 'planetary'].includes(t.kind); if (m > limitMag(o) - (dim ? 3.2 : 1)) continue; if (dim && this.adapt < 0.45 && m > 5) continue; if (blur > Math.max(9, 120 / o.power * 9)) continue; if (['Jupiter', 'Saturn', 'Mars', 'M57', 'NGC7662'].includes(t.id) && o.power < 28) continue; best = a / lim; hit = t; }
    if (hit && !this.seenTonight.includes(plain(hit.name)) && this.progress.logged.has(hit.id)) { this.logT += this.dt; if (this.logT > 2.4) { this.logT = 0; this.seenTonight.push(plain(hit.name)); } return; }
    if (!hit || this.progress.logged.has(hit.id)) { this.logT = 0; return; } this.logT += this.dt; if (this.logT > 2.4) { this.logT = 0; this.seenTonight.push(plain(hit.name)); this.progress.logged.add(hit.id); store.set('log', [...this.progress.logged]); this.sound.logged(); this.say(`You found ${plain(hit.name)}`, 5); this.onLogged(hit); this.onChange(); }
  }
  private prompt(dt: number) {
    const K = (k: string) => `<kbd>${k}</kbd>`; this.noteT -= dt; this.hintT -= dt; let h = ''; const R = this.rig, m = this.mode; for (const k in this.tips) this.tips[k] -= dt; if (m === 'title' || this.paused) { this.onPrompt(''); this.onCorner(''); this.onDot(''); return; }
    const has = (k: string) => (this.tips[k] ?? 0) > 0, hint = (k: string, t: string) => `<span>${K(k)} ${t}</span>`; this.onDot(m !== 'walk' ? '' : this.hover ? 'hot' : this.pitch > 0.3 && !this.yard.house.roomAt(this.pos.x, this.pos.z) ? '' : 'on'); this.onCorner(this.optical ? '' : hint('Tab', 'Field Guide') + (m === 'walk' ? (this.held ? hint('Q', `Put down the ${PART[this.held].name}`) : '') + (this.wearing && (has('L') || this.headlamp) ? hint('L', 'Headlamp') : '') + (this.carried.includes('flashlight') ? hint('F', 'Flashlight') : '') + (has('V') ? hint('V', 'Watch and compass') : '') + (has('T') || this.laser ? hint('T', 'Laser pointer') : '') : ''));
    // one main action, the other keys smaller below it, and now and then a message
    const cap = (t: string) => t[0].toUpperCase() + t.slice(1), row = (l: [string, string][]) => l.length ? `<div class="more">${l.map(([k, t]) => `<span>${k.split(' ').map(K).join('')} ${t}</span>`).join('')}</div>` : '', act = (k: string, t: string) => `<div class="main">${K(k)} ${t}</div>`, note = (t: string) => `<div class="note">${t.replace(/\b(Press|press) (Tab|[A-Z])\b/g, (_, a, b) => `${a} ${K(b)}`)}</div>`, acts = () => { const [a, ...b] = this.hover!.acts; return a ? act(a.key, cap(a.label)) + row(b.map((x) => [x.key, cap(x.label)])) : ''; };
    const tab = this.note.startsWith('Press Tab'); const sig = this.hover ? this.hover.acts.map((a) => a.label).join() + (this.hover.note ?? '') : ''; if (sig !== this.sig) { this.sig = sig; if (sig && this.noteT < this.noteLen - 1.1) this.noteT = 0; }
    if (this.noteT > 0 && !(tab && (this.hover || m !== 'walk')) && !(this.hover && this.noteT < this.noteLen - 2.4)) h = note(this.note) + (m === 'walk' && this.hover?.acts.length && !tab ? acts() : '');
    else if (m === 'walk' && this.hover) h = this.hover.note ? note(this.hover.note) : acts();
    else if (m === 'level') h = row([['W A S D', 'Centre the bubble']]) + act('E', 'Done');
    else if (m === 'balance') h = row([['A D', !R.scope || this.slideSel !== R.scope ? 'Slide this weight' : 'Slide the telescope'], ...(R.scope || R.weights.length > 1 ? [['W S', 'Choose another part'] as [string, string]] : [])]) + act('E', R.scope ? 'Lock the mount' : 'Done');
    else if (m === 'pad') { const st = this.pad.stage; h = st === 'star' || st === 'list' ? act('E', 'Go there') + row([['W S', 'Choose'], ['X', 'Hang it up']]) : row([['X', 'Hang it up']]); }
    else if (m === 'aim') h = row([['A D', 'Turn the mount']]) + act('E', 'Done');
    else if (m === 'tilt') h = row([['W S', 'Tilt the mount']]) + act('E', 'Done');
    else if (m === 'polar') h = row([['A D', 'Side bolts'], ['W S', 'Altitude bolt']]) + act('E', 'Done');
    else if (m === 'grab') h = act('E', 'Let go'); else if (m === 'chair') h = this.hintT > 4 ? act('E', this.chairAt.lie ? 'Get up' : 'Stand up') : '';
    else if (m === 'eyepiece' && R.capOn && this.hintT < 4) h = note('You see nothing'); else if (m === 'eyepiece' && this.keys.has('KeyR')) h = row([['W A S D', 'Move the dark hole to the middle of the blurred star']]); else if (m === 'eyepiece' && this.pad.waiting && this.hintT < 5) h = act('G', `Confirm when ${this.pad.star!.name} is centred`);
    else if (this.hintT > 0) h = m === 'finder' ? act('E', 'Step back') + row([['W A S D', 'Move'], ['Shift', 'Hold to turn the finder screws'], ['F', 'Eyepiece']]) : m === 'eyepiece' ? act('E', 'Step back') + row([['W A S D', 'Move'], ['Scroll', 'Focus'], ['Right mouse', 'Look closer']]) : '';
    this.onPrompt(h);
  }

  // ---- display ----------------------------------------------------------------------------------
  private get dpr() { return Math.min(2, devicePixelRatio || 1) * this.scale; }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(1); const W = Math.max(320, Math.round(w * this.dpr)), H = Math.max(200, Math.round(h * this.dpr)); this.r.setSize(W, H, false); this.pipe.resize(W, H); this.optics.resize(W, H); this.reticle.resize(W, H); }
  applyQuality() { const q = this.settings.quality; this.pipe.ao = q !== 'low'; const s = q === 'high' ? 1 : q === 'medium' ? 0.8 : q === 'low' ? 0.6 : this.scale; if (s !== this.scale) { this.scale = s; this.resize(); } }
  /** Trades resolution for a steady frame rate when quality is set to auto. */
private qualityHold = 0; private quality(dt: number) { if (this.settings.quality !== 'auto' || this.paused) return; this.ft = lerp(this.ft, dt * 1000, 0.05); this.qualityHold -= dt; if (++this.ftN < 60 || this.qualityHold > 0) return; this.ftN = 0; const s = this.scale; if (this.ft > 23 && s > 0.5) { this.scale = Math.max(0.5, s * 0.85); this.qualityHold = 1.5; this.climb = 0; } else if (this.ft < 17.2 && s < 1 && ++this.climb > 12) { this.scale = Math.min(1, s * 1.1); this.climb = 0; this.qualityHold = 8; } if (s !== this.scale) this.resize(); }
  private climb = 0;
  altAz(t: Target) { return Ephemeris.altAz(this.targetDir(t)); }
}
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const DOORWAY = new THREE.Box3(V(-1.85, 0.36, -10.16), V(-0.15, 2.5, -10.02));
const R_at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
const POLARIS_R = (p: THREE.Vector3) => p.angleTo(POLE);
const R0 = (r: Rig) => r.slipping ? 'You locked it far out of balance, so it will slip and swing' : 'Locked, but it is not balanced yet';
