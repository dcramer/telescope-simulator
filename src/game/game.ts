import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { DEG, clamp, lerp } from '../core/noise';
import { limitMag, OpticsRenderer, type Optic } from '../core/optics';
import { Pipeline } from '../core/pipeline';
import { box, Kit, rbox, cyl } from '../core/kit';
import { Sky, NAKED, STAR_LAYER, CHART_LAYER } from '../sky/sky';
import { TARGETS, type Target } from '../sky/catalog';
import { Ephemeris, POLE, SIDEREAL, vec } from '../sky/ephem';
import { SHED, TABLE, Yard } from '../world/yard';
import { HOUSE, LIGHTS } from '../world/house';
import { Rig, buildPart, type Model } from '../gear/rig';
import { mats } from '../gear/materials';
import { EYEPIECES, FINDERS, PART, PARTS, SCOPES, type EyepieceId } from '../gear/specs';
import { Sound } from './audio';
import { Reticle } from './reticle';
import { LESSONS, NIGHTS, type Lesson, type Progress } from './lessons';
import { loadSkyTextures } from '../core/assets';

(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree; (THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree; THREE.Mesh.prototype.raycast = acceleratedRaycast;

export type Mode = 'title' | 'walk' | 'level' | 'balance' | 'polar' | 'eyepiece' | 'finder' | 'grab' | 'chair';
interface Act { key: string; label: string; run: () => void }
interface Hover { objs: THREE.Object3D[]; acts: Act[]; note?: string }
interface Home { pos: THREE.Vector3; rot: THREE.Euler }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const store = { get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem('telescope.' + k) ?? '') as T; } catch { return d; } }, set(k: string, v: unknown) { try { localStorage.setItem('telescope.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
const POLARIS = vec(37.9546, 89.2641);

export class Game {
  r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(68, 1, 0.03, 3000);
  pipe = new Pipeline(this.r); optics = new OpticsRenderer(this.pipe); sky = new Sky(); yard = new Yard(); sound = new Sound(); reticle = new Reticle(); rig!: Rig; models: Record<string, Model> = {};
  mode: Mode = 'title'; time = 0; rate = 1; paused = false;
  pos = V(-1, 0, -7.4); yaw = Math.PI; pitch = 0.02; private vel = V(); private bob = 0; private eyeH = 1.58;
  private keys = new Set<string>(); private look = new THREE.Vector2(); private drag = new THREE.Vector2(); private wheel = 0; private lean = 1; private rmb = false;
  held = ''; private heldPos = V(); private homes: Record<string, Home> = {}; private ghosts: Record<string, THREE.Group> = {}; private ghost?: THREE.Group; private ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  private tweens: { g: THREE.Object3D; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion; t: number; len: number; snd?: () => void }[] = [];
  hover: Hover | null = null; private ray = new THREE.Raycaster(); private note = ''; private noteT = 0; private hintT = 0;
  headlamp: 0 | 1 | 2 = 0; private torch = new THREE.SpotLight(0xff2a12, 0, 24, 0.62, 0.75, 1.3); private whiteT = 0; dazzle = 0; adapt = 0;
  laser = false; private beam!: THREE.Mesh; private beamDir = V(0, 1, 0);
  target: Target | null = null; private goto: { a: number; d: number } | null = null; private slewV = new THREE.Vector2(); private shake = 0; private strainPh = 0;
  private camFrom = { p: V(), q: new THREE.Quaternion() }; private camT = 1; private fade = 0; private logT = 0; private env?: THREE.WebGLRenderTarget; private envT = 0; private pmrem = new THREE.PMREMGenerator(this.r);
  lesson: Lesson = LESSONS[0]; night = NIGHTS[0]; seeing = 1.1; private neighbourT = 210; private neighbourOn = 0; private owlT = 70;
  progress: Progress = { finderAligned: false, polarDone: false, logged: new Set(store.get<string[]>('log', [])), focused: false, lightsOut: false, lit: [], adapted: 0, lookedAt: '', usedPowers: 0, usedMask: false }; private powers = new Set<string>();
  settings = Object.assign({ help: 'guided' as 'guided' | 'hobbyist' | 'purist', sens: 1, volume: 0.7, quality: 'auto' as 'auto' | 'high' | 'medium' | 'low', constellations: false }, store.get('settings', {}));
  private scale = 1; private ft = 16; private ftN = 0; onPrompt: (html: string) => void = () => {}; onLogged: (t: Target) => void = () => {}; onChange: () => void = () => {}; onMenu: () => void = () => {};
  private chairs = [{ x: -7.7, z: 5.5 }, { x: -5.0, z: 5.0 }];

  // ---- loading --------------------------------------------------------------------------------
  async load(step: (t: string, f: number) => void) {
    this.r.autoClear = false; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.domElement.className = 'view'; document.body.prepend(this.r.domElement); this.resize(); addEventListener('resize', () => this.resize());
    const breathe = () => new Promise((r) => setTimeout(r, 20));
    step('Loading the stars', 0.1); await breathe(); const base = import.meta.env.BASE_URL + 'data/'; await this.sky.load(base, await loadSkyTextures(base)); this.sky.addTo(this.scene);
    step('Loading the yard', 0.45); await breathe(); this.yard.build(base); this.yard.poster(this.sky.names, this.sky.chart.geometry.attributes.position as THREE.BufferAttribute); this.crates(); this.scene.add(this.yard.group);
    step('Loading the telescopes', 0.75); await breathe(); for (const p of PARTS) { this.models[p.id] = buildPart(p.id); this.models[p.id].group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.geometry as any).computeBoundsTree?.(); }); await (p.kind === 'scope' ? breathe() : 0); }
    this.rig = new Rig(this.models); this.rig.root.position.y = 0.035; this.scene.add(this.rig.root); this.layout(); this.lights(); this.input(); this.setNight(this.night.id); this.refreshEnv();
    step('Almost ready', 0.95); await breathe(); this.titleScene(); this.r.compile(this.scene, this.cam); step('', 1);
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
    const F = SHED.floor; h('altaz', 7.0, 0.45, -2.72, 0, 0.5); h('eq', 7.48, 0.45, -2.74, 0, 2.6); h('heavyEq', 8.45, 0.45, -2.74, 0, 2.6); h('tripod', 7.05, F, 1.05, 0, 0.4); h('heavyTripod', 8.5, F, 1.0, 0, 0.9); h('dobBase', 9.35, F, -2.62, 0, 0.4); h('dob', 9.6, F + SCOPES.dob.len / 2, 1.4, Math.PI / 2, 0.4);
    for (const p of PARTS) { const g = this.models[p.id].group; this.scene.add(g); this.putHome(p.id, true); }
  }
  private putHome(id: string, now = false) { const g = this.models[id].group, h = this.homes[id]; if (now) { this.scene.add(g); g.position.copy(h.pos); g.rotation.copy(h.rot); g.scale.setScalar(1); g.updateMatrixWorld(true); } else this.fly(g, this.scene, h.pos, new THREE.Quaternion().setFromEuler(h.rot), 0.5, () => this.sound.clunk(PART[id].mass * 0.7)); if (PART[id].kind === 'head') { const n = this.models[id].extra; n.az.rotation.y = 0; n.ra.rotation.y = id === 'altaz' ? 0 : -Math.PI / 2; n.dec.rotation.x = 0; } if (PART[id].kind === 'scope') this.models[id].extra.cap.visible = true; if (id === 'dobBase') { this.models[id].extra.head.ra.rotation.y = 0; } }
  private fly(g: THREE.Object3D, parent: THREE.Object3D, p1: THREE.Vector3, q1: THREE.Quaternion, len = 0.4, snd?: () => void) { this.tweens = this.tweens.filter((t) => t.g !== g); parent.attach(g); this.tweens.push({ g, p0: g.position.clone(), q0: g.quaternion.clone(), p1: p1.clone(), q1: q1.clone(), t: 0, len, snd }); }
  private lights() {
    this.torch.target.position.set(0, 0, -1); const h = new THREE.Group(); h.add(this.torch, this.torch.target); this.torch.position.set(0.03, 0.11, 0.05); this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.02; this.torch.shadow.camera.near = 0.25; this.torch.shadow.autoUpdate = false; this.cam.add(h); this.scene.add(this.cam); this.cam.layers.enable(STAR_LAYER); this.cam.layers.enable(CHART_LAYER);
    const g = new THREE.CylinderGeometry(0.3, 0.0004, 1600, 8, 1, true).translate(0, 800, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying float t; void main(){ t=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'varying float t; void main(){ float a=t*1600.0; gl_FragColor=vec4(vec3(0.12,1.0,0.28)*(0.5*exp(-a/9.0)+0.24),1.0); }' });
    this.beam = new THREE.Mesh(g, m); this.beam.renderOrder = 12; this.beam.frustumCulled = false; this.beam.visible = false; this.scene.add(this.beam);
  }
  private refreshEnv() { const was = this.rig.root.visible; this.rig.root.visible = false; const v = this.nakedView(); this.sky.prepare(Object.assign(new THREE.Object3D(), { matrixWorld: new THREE.Matrix4().makeTranslation(0, 1.4, 0) }) as unknown as THREE.Camera, v, 256, 256); const t = this.pmrem.fromScene(this.scene, 0.015, 0.1, 1500, { position: V(1.2, 1.4, 0) } as any); this.env?.dispose(); this.env = t; this.scene.environment = t.texture; this.scene.environmentIntensity = 0.95; this.rig.root.visible = was; this.envT = 0; }

  // ---- input ----------------------------------------------------------------------------------
  private input() {
    const el = this.r.domElement; addEventListener('keydown', (e) => { if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); if (!this.paused && this.mode !== 'title') this.press(e.code); }); addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.rmb = false; });
    addEventListener('mousemove', (e) => { if (this.paused || document.pointerLockElement !== el) return; const k = 0.00125 * this.settings.sens; if (this.mode === 'eyepiece' || this.mode === 'finder') { if (e.buttons & 1) { this.drag.x += e.movementX; this.drag.y += e.movementY; } return; } this.look.x += e.movementX * k; this.look.y += e.movementY * k; });
    el.addEventListener('mousedown', (e) => { if (this.paused || this.mode === 'title') return; if (document.pointerLockElement !== el) { this.lock(); return; } if (e.button === 2) this.rmb = true; if (e.button === 0 && !['eyepiece', 'finder'].includes(this.mode)) this.press('KeyE'); }); addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; }); addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('wheel', (e) => { if (!this.paused) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== el && !this.paused && this.mode !== 'title') this.onMenu(); });
  }
  lock() { try { const p = this.r.domElement.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* not allowed yet */ } }
  private press(c: string) {
    const v = this.mode;
    if (c === 'KeyL') return this.setHeadlamp(((this.headlamp + 1) % 3) as 0 | 1 | 2);
    if (c === 'KeyT') { if (!this.target) return this.say('Choose something to look at in your notebook first'); this.laser = !this.laser; this.sound.click(); return; }
    if (c === 'KeyC') { this.settings.constellations = !this.settings.constellations; this.saveSettings(); return; }
    if (c === 'KeyG' && this.rig.equatorial && this.rig.scope && ['walk', 'eyepiece', 'finder'].includes(v)) return this.sendMount();
    if ((v === 'eyepiece' || v === 'finder') && c === 'KeyF') { if (v === 'eyepiece' && this.rig.finder) return this.enter('finder'); if (v === 'finder' && this.rig.ready) return this.enter('eyepiece'); return this.say(v === 'eyepiece' ? 'There is no finder on the telescope' : 'There is no eyepiece in the telescope'); }
    if (v !== 'walk') { if (c === 'KeyE' || c === 'Space') this.leave(); return; }
    const a = this.hover?.acts.find((x) => x.key === c.replace('Key', '')); if (a) a.run();
  }
  say(t: string, sec = 3.5) { this.note = t; this.noteT = this.noteLen = sec; }
  private noteLen = 0; private sig = ''; private slots: Record<string, THREE.Object3D> = {}; private casePos = V();
  /** White light has just gone away: the longer it was on, the less you can see now. */
  private blind() { this.dazzle = Math.max(this.dazzle, clamp(this.whiteT / 1.5, 0.35, 1)); this.adapt = 0; this.whiteT = 0; }
  setHeadlamp(m: 0 | 1 | 2) { if (this.headlamp === 2 && m !== 2) this.blind(); this.headlamp = m; this.sound.click(); this.torch.color.set(m === 2 ? 0xf3f6ff : 0xff1c08); this.onChange(); }

  // ---- rig actions ----------------------------------------------------------------------------
  private pick(id: string) { if (this.held) return; this.held = id; const g = this.models[id].group; this.tweens = this.tweens.filter((t) => t.g !== g); this.heldPos.setFromMatrixPosition(g.matrixWorld); this.scene.attach(g); this.sound.pickup(); this.hover = null; }
  private place(id: string) {
    const f = this.rig.fit(id); if (!f.ok) { this.say(f.why!); return; }
    const g = this.models[id].group; this.held = ''; g.updateMatrixWorld(true); const w = g.matrixWorld.clone();
    this.rig.attach(id); if (PART[id].kind === 'mask') this.progress.usedMask = true; if (PART[id].kind === 'eyepiece') { this.powers.add(id); this.progress.usedPowers = this.powers.size; } if (PART[id].kind === 'finder') this.progress.finderAligned = false; if (PART[id].kind === 'head' || PART[id].kind === 'base') this.progress.polarDone = false;
    if (!['weight', 'scope', 'filter'].includes(PART[id].kind)) { const p1 = g.position.clone(), q1 = g.quaternion.clone(), l = g.parent!.matrixWorld.clone().invert().multiply(w), s = V(); l.decompose(g.position, g.quaternion, s); this.tweens.push({ g, p0: g.position.clone(), q0: g.quaternion.clone(), p1, q1, t: 0, len: 0.3, snd: () => this.sound.clunk(PART[id].mass) }); } else this.sound.clunk(PART[id].mass);
    if (this.rig.slipping && this.rig.scope) this.say(this.rig.raTorque() > 0 ? 'There are not enough counterweights, so the telescope swings down' : 'The weight side is now heavier. Balance the mount before you use it', 5); this.onChange();
  }
  private takeOff(id: string) { const b = this.rig.blocker(id); if (!b.ok) return this.say(b.why!); this.rig.detach(id); this.goto = null; if (PART[id].kind === 'eyepiece') this.shake = 1; this.pick(id); this.onChange(); }
  sendMount() { if (this.settings.help === 'purist') return this.say('Automatic pointing is off in expert mode'); if (!this.target) return this.say('Choose something to look at in your notebook first'); if (this.rig.slipping) return this.say('Balance the mount first'); const w = this.targetDir(this.target); if (w.y < 0.08) return this.say(`${this.target.name} is too low right now`); const s = this.rig.solve(w, true); if (!s) return this.say('The mount cannot reach that far'); this.goto = s; this.say(`Moving to ${this.target.name}`); }
  targetEq(t: Target) { return t.body ? this.sky.eph.bodies.get(t.body)!.dir : vec(t.ra, t.dec); }
  targetDir(t: Target) { return this.sky.eph.toWorld(this.targetEq(t)); }

  // ---- modes ----------------------------------------------------------------------------------
  enter(m: Mode) {
    if (m === 'eyepiece' && !this.rig.ready) return this.say(this.rig.eyepiece ? 'Put in the star diagonal first' : 'There is no eyepiece in the telescope'); this.camFrom.p.copy(this.cam.position); this.camFrom.q.copy(this.cam.quaternion); this.camT = this.optical ? 0.75 : 0; this.mode = m; this.lean = 1; this.hintT = 9; this.hover = null; this.slewV.set(0, 0); this.wheel = 0; this.sound.click();
  }
  leave() { const m = this.mode; if (m === 'polar') this.progress.polarDone = this.rig.polarError() < 0.25 * DEG; if (m === 'balance') { this.rig.dswing = 0; if (this.rig.balanced) this.say('The mount is balanced'); } if (m === 'finder' || m === 'eyepiece') this.fade = 1; this.reticle.clear(); this.camFrom.p.copy(this.cam.position); this.camFrom.q.copy(this.cam.quaternion); this.camT = 0; this.mode = 'walk'; this.sound.click(); this.onChange(); }
  get optical() { return this.mode === 'eyepiece' || this.mode === 'finder' || this.mode === 'polar'; }
  /** Puts a finished telescope on the pad without the walking about. */
  quickSetup(scope: keyof typeof SCOPES, head: string, tidy = true) {
    this.clearRig(); const S = SCOPES[scope]; const ids = scope === 'dob' ? ['dobBase', 'dob'] : [head === 'heavyEq' ? 'heavyTripod' : 'tripod', head, ...(head === 'eq' ? ['w5a', 'w5b'] : head === 'heavyEq' ? ['w10a', 'w10b', 'w10c'] : []), scope]; ids.push('finder850'); if (S.diagonal) ids.push('diagonal'); ids.push('e32');
    for (const i of ids) this.rig.attach(i); const R = this.rig; R.tiltX = R.tiltZ = 0; R.setCap(false); R.finderX = R.finderY = 0; R.polarAz = 0.02 * DEG; R.polarAlt = -0.015 * DEG; R.focus = R.bestFocus; this.autoBalance(); this.progress.finderAligned = true; this.progress.polarDone = true; R.pose(); if (tidy) this.sound.clunk(8); this.onChange();
  }
  private autoBalance() { const R = this.rig; if (!R.equatorial) return; const h = R.headSpec!; while (R.weights.length) { for (R.weightPos = h.bar[0]; R.weightPos < h.bar[1]; R.weightPos += 0.002) if (Math.abs(R.raTorque()) < R.raTolerance * 0.5) break; if (Math.abs(R.raTorque()) < R.raTolerance || R.raTorque() > 0) break; const w = R.weights[R.weights.length - 1]; R.detach(w); this.putHome(w, true); } for (R.slide = -0.12; R.slide < 0.12; R.slide += 0.001) if (Math.abs(R.decTorque()) < R.decTolerance * 0.4) break; }
  clearRig() { for (const id of [...this.rig.parts()].reverse()) if (this.rig.parts().includes(id)) for (const x of this.rig.detach(id)) this.putHome(x, true); if (this.held) { this.putHome(this.held, true); this.held = ''; } this.rig.swing = this.rig.dswing = 0; this.goto = null; }
  toTitle() { this.headlamp = 0; this.laser = false; this.titleScene(); }
  private titleScene() { this.quickSetup('sct8', 'eq', false); const s = this.rig.solve(V(-0.62, 0.62, 0.55).normalize()); if (s) this.rig.setAngles(s.a, s.d); this.yard.setLights({ porch: 1, strings: 1, living: 1, kitchen: 1 }); this.yard.shed = 1; this.adapt = 0.75; }
  startLesson(id: string) { this.lesson = LESSONS.find((l) => l.id === id)!; this.clearRig(); this.setNight(this.lesson.night); this.target = TARGETS.find((t) => t.id === this.lesson.target) ?? null; this.powers.clear(); Object.assign(this.progress, { finderAligned: false, polarDone: false, usedPowers: 0, usedMask: false }); this.yard.setLights({ porch: 1, strings: 1, living: 1, kitchen: 1, den: 1 }); this.yard.shed = 2; if (this.yard.house.doorOpen) this.yard.house.toggleDoor(); this.adapt = 0; this.dazzle = 0; this.headlamp = 0; this.laser = false; this.pos.set(-1.35, HOUSE.floor, -12.9); this.yaw = Math.PI; this.pitch = -0.03; this.mode = 'walk'; this.camT = 1; this.fade = 1; this.lock(); this.sound.start(); this.sound.setWarm(this.night.warm); this.hintT = 14; this.say('Press Tab to open your field notebook', 9); this.refreshEnv(); this.onChange(); }
  setNight(id: string) { this.night = NIGHTS.find((n) => n.id === id)!; let ms = this.night.ms(); if (!ms) { ms = Date.now(); this.sky.eph.set(ms); let k = 0; while (this.sky.eph.sunAlt > -15 && k++ < 96) { ms += 15 * 60000; this.sky.eph.set(ms); } } this.sky.eph.set(ms); this.sky.tick(this.time); this.sound.setWarm(this.night.warm); this.envT = 0.01; this.seeing = 0.9 + Math.random() * 0.6; }
  wait(min: number) { const to = this.sky.eph.ms + min * 60000; this.sky.eph.set(to); if (this.sky.eph.sunAlt > -8) { this.sky.eph.set(to - min * 60000); this.say('It is almost morning. You cannot wait any longer'); return; } if (this.rig.equatorial && this.rig.strain < 0.95) { this.rig.a -= SIDEREAL * min * 60; const u = this.rig.pointing(); if (this.rig.a < -190 * DEG && u) { const s = this.rig.solve(u.dir); if (s) this.rig.a = s.a; } this.rig.pose(); } this.fade = 1; this.envT = 0.01; }
  saveSettings() { store.set('settings', this.settings); this.sound.setVolume(this.settings.volume); this.applyQuality(); this.onChange(); }

  // ---- what is under your gaze ------------------------------------------------------------------
  private findHover(): Hover | null {
    const o = this.cam.position, d = V(0, 0, -1).applyQuaternion(this.cam.quaternion); this.ray.set(o, d); this.ray.far = 3.2; this.ray.layers.set(0); const R = this.rig;
    const hit = (g: THREE.Object3D) => { const h = this.ray.intersectObject(g, true).find((x) => (x.object as THREE.Mesh).isMesh && x.object.visible); return h ? h.distance : Infinity; };
    if (this.held) {
      const id = this.held, home = this.homes[id].pos, kind = PART[id].kind, small = this.slots[id], see = (p: THREE.Vector3, r: number, far: number) => { const v = p.clone().sub(o), l = v.length(); return l < far && v.normalize().angleTo(d) < Math.max(0.09, r / l); }, inPlace = small ? see(this.casePos, 0.42, 2.7) : see(home.clone().add(V(0, kind === 'base' ? 0.4 : 0.1, 0)), 0.5, 3);
      if (inPlace) { if (!small && this.settings.help !== 'purist') this.showGhost(id, true); return { objs: small ? [small] : [], acts: [{ key: 'E', label: small ? `put the ${PART[id].name} back in its slot` : `put the ${PART[id].name} back`, run: () => { this.held = ''; this.putHome(id); this.onChange(); } }] }; }
      const flat = Math.hypot(o.x, o.z), near = flat < 3.4 && [0.05, 0.6, 1.05, 1.45].some((y) => see(V(0, y, 0), 0.6, 4.2)); if (!near) return null; const f = R.fit(id); if (!f.ok) return { objs: [], acts: [], note: f.why };
      if (this.settings.help !== 'purist') this.showGhost(id); return { objs: [], acts: [{ key: 'E', label: kind === 'base' ? `set down the ${PART[id].name}` : `attach the ${PART[id].name}`, run: () => this.place(id) }] };
    }
    let best: Hover | null = null, dist = 3.2; const M = this.models;
    // loose gear: small things get some forgiveness
    let soft: string | null = null, softA = 0.045; const fitted = new Set(R.parts());
    for (const p of PARTS) { if (fitted.has(p.id)) continue; const g = M[p.id].group, c = V().setFromMatrixPosition(g.matrixWorld); if (c.distanceTo(o) > 4.2) continue; const t = hit(g); if (t < dist) { dist = t; best = this.pickHover(p.id); soft = null; } else if (['eyepiece', 'filter', 'barlow', 'diagonal', 'finder'].includes(p.kind)) { const v = c.add(V(0, 0.03, 0)).sub(o), l = v.length(), a = v.normalize().angleTo(d); if (a < softA && l < 2.4 && l < dist + 0.1) { softA = a; soft = p.id; } } }
    if (soft && dist > 0.2) best = this.pickHover(soft);
    if (!best) for (const id of ['tripod', 'heavyTripod', 'dobBase', 'dob']) if (!fitted.has(id)) { const v = this.homes[id].pos.clone().setY(0.45).sub(o), l = v.length(); if (l < 2.7 && v.normalize().angleTo(d) < 0.36 / l) { best = this.pickHover(id); break; } } // you can see straight between a tripod's legs
    const consider = (t: number, h: () => Hover) => { if (t < dist) { dist = t; best = h(); } };
    if (R.base) { // parts are nested inside each other, so find which one the nearest surface belongs to
      const owner = new Map<THREE.Object3D, string>(R.parts().map((p) => [M[p].group, p])), h = this.ray.intersectObject(R.root, true).find((x) => { for (let n: THREE.Object3D | null = x.object; n; n = n.parent) if (!n.visible) return false; return true; });
      if (h) { let n: THREE.Object3D | null = h.object; while (n && !owner.has(n)) n = n.parent; if (n) consider(h.distance, () => this.rigHover(owner.get(n!)!)); }
      let near = 1, pickd = ''; for (const id of [R.eyepiece, R.finder, R.diagonal ? 'diagonal' : ''].filter(Boolean)) { const m = M[id].group.children[0] as THREE.Mesh; m.geometry.computeBoundingBox(); const c = m.localToWorld(m.geometry.boundingBox!.getCenter(V())), v = c.sub(o), l = v.length(), q = v.normalize().angleTo(d) / (0.035 / l + 0.012) * (id === 'diagonal' ? 1.6 : 1); if (l < Math.min(2.4, dist + 0.15) && q < near) { near = q; pickd = id; } } if (pickd) best = this.rigHover(pickd);
      if (!best && R.base) { const v = V(0, 0.5, 0).sub(o), l = v.length(); if (l < 3 && v.normalize().angleTo(d) < 0.4 / l) best = this.rigHover(R.base); }
    }
    for (const c of this.chairs) { const v = V(c.x, 0.5, c.z).sub(o), l = v.length(); if (l < 2 && v.normalize().angleTo(d) < 0.3 && l < dist) { dist = l; best = { objs: [], acts: [{ key: 'E', label: 'sit down', run: () => { this.chairAt = c; this.enter('chair'); this.pitch = 0.7; } }] }; } }
    const spot = (p: THREE.Vector3, r: number, a: () => Act, obj?: THREE.Object3D) => { const v = p.clone().sub(o), l = v.length(); if (l < 2.6 && v.normalize().angleTo(d) < r / l && l < dist + 0.3) { dist = l; best = { objs: obj ? [obj] : [], acts: [a()] }; } };
    const Y = this.yard, H = Y.house; for (const w of H.switches) { if (o.clone().sub(w.pos).dot(w.normal) < 0.05) continue; const n = LIGHTS[w.light].name; spot(w.pos, 0.075, () => ({ key: 'E', label: `turn ${Y.on[w.light] ? 'off' : 'on'} the ${n}`, run: () => { Y.on[w.light] = Y.on[w.light] ? 0 : 1; this.sound.click(); this.envT = 0.6; this.onChange(); } }), w.group); }
    { const v = H.doorPos.clone().sub(o), l = v.length(), flat = Math.hypot(v.x, v.z); if (flat < 2 && Math.abs(v.x) < 1.6 && dist > l - 0.25 && (H.doorOpen ? flat < 1.7 && Math.abs(d.y) < 0.75 && v.setY(0).normalize().angleTo(d.clone().setY(0).normalize()) < 0.45 : this.ray.ray.intersectBox(DOORWAY, V()) !== null) && !best) best = { objs: H.doorObjs, acts: [{ key: 'E', label: H.doorOpen ? 'close the back door' : 'open the back door', run: () => { H.toggleDoor(); this.sound.clunk(2); this.onChange(); } }] }; }
    spot(this.yard.shedSwitch, 0.17, () => ({ key: 'E', label: ['switch the shed to red light', 'switch the shed to white light', 'turn the shed light off'][this.yard.shed], run: () => { const Y = this.yard; if (Y.shed === 2 && this.whiteT > 0) this.blind(); Y.shed = ((Y.shed + 1) % 3) as 0 | 1 | 2; this.sound.click(); this.envT = 0.6; this.onChange(); } })); return best;
  }
  private chairAt = this.chairs[0];
  private pickHover(id: string): Hover { return { objs: [this.models[id].group], acts: [{ key: 'E', label: `pick up the ${PART[id].name}`, run: () => this.pick(id) }] }; }
  private rigHover(id: string): Hover {
    const R = this.rig, k = PART[id].kind, M = this.models, x: Act = { key: 'X', label: k === 'eyepiece' || k === 'barlow' ? 'take it out' : k === 'base' ? `carry the ${PART[id].name} away` : `take the ${PART[id].name} off`, run: () => this.takeOff(id) }, own = (i: string) => M[i].group.children.filter((c) => !fittedRoots.has(c)), fittedRoots = new Set<THREE.Object3D>(R.parts().map((p) => M[p].group)); let objs: THREE.Object3D[] = own(id);
    const act = (label: string, run: () => void, extra: Act[] = [x]): Hover => ({ objs, acts: [{ key: 'E', label, run }, ...extra] });
    if (k === 'base' && id !== 'dobBase') { objs = M[id].group.children.filter((c) => c !== M[id].extra.top); return act('level the tripod', () => this.enter('level')); }
    if (k === 'base') { if (R.scope) return act('move the telescope', () => this.enter('grab'), []); return { objs, acts: [x] }; }
    if (k === 'weight') { objs = R.weights.map((w) => M[w].group); return act('balance the mount', () => { if (!R.scope) return this.say('Put the telescope on first, then balance it'); this.enter('balance'); }); }
    if (k === 'head') { objs = this.headMeshes(id); return R.equatorial ? act('polar align', () => { this.enter('polar'); }) : R.scope ? act('move the telescope', () => this.enter('grab'), []) : { objs, acts: [x] }; }
    if (k === 'mask') return act('take the mask off', () => { R.detach('mask'); this.putHome('mask'); }, []);
    if (k === 'scope') { objs = [M[id].group.children[0]]; if (R.capOn) { objs = [M[id].extra.cap]; return act('take off the dust cap', () => { R.setCap(false); this.sound.clunk(0.6); this.onChange(); }); } return act('move the telescope', () => { if (R.slipping) return this.say('Balance the mount first, or it will swing'); this.enter('grab'); }); }
    if (k === 'finder') return act('look through the finder', () => this.enter('finder')); const out = k === 'eyepiece' && R.filter ? { key: 'X', label: `unscrew the ${PART[R.filter].name}`, run: () => this.takeOff(R.filter) } : x; return act('look through the telescope', () => this.enter('eyepiece'), [out]);
  }
  private headMeshes(id: string) { const n = this.models[id].extra, out: THREE.Object3D[] = []; for (const g of [n.az, n.alt, n.ra, n.dec]) out.push(g.children[0]); return out; }
  private showGhost(id: string, home = false) { let g = this.ghosts[id]; if (!g) { g = this.models[id].group.clone(true); g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = this.ghostMat; m.castShadow = m.receiveShadow = false; m.renderOrder = 11; } }); this.ghosts[id] = g; } if (home) { this.scene.add(g); g.position.copy(this.homes[id].pos); g.rotation.copy(this.homes[id].rot); this.ghost = g; return; } this.rig.socket(id).add(g); g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1); if (PART[id].kind === 'weight') g.position.y = this.rig.weightPos + this.rig.weights.length * this.rig.headSpec!.weightStep; this.ghost = g; }

  // ---- frame ------------------------------------------------------------------------------------
  frame(dt: number) {
    dt = Math.min(dt, 0.05); this.dt = dt; this.time += dt; const t = this.time, R = this.rig; if (this.ghost) { this.ghost.removeFromParent(); this.ghost = undefined; }
    if (!this.paused) { this.sky.eph.ms += dt * 1000 * this.rate; } this.sky.tick(t); this.yard.update(dt, t, this.sky.moonDir(), this.sky.moonlight); this.mount(dt);
    const L = this.look; if (!this.paused) this.control(dt); L.set(0, 0); this.wheel = 0; this.drag.set(0, 0);
    for (const w of this.tweens) { w.t = Math.min(1, w.t + dt / w.len); const e = 1 - (1 - w.t) ** 3; w.g.position.lerpVectors(w.p0, w.p1, e); w.g.quaternion.slerpQuaternions(w.q0, w.q1, e); if (w.t === 1) w.snd?.(); } this.tweens = this.tweens.filter((w) => w.t < 1);
    this.eyes(dt); this.camera(dt); if (this.held) this.carry(dt); this.pointer(dt);
    if (this.mode === 'walk' && this.camT >= 1 && !this.paused) this.hover = this.findHover(); else if (this.mode !== 'walk') this.hover = null; this.prompt(dt); if (this.envT > 0 && (this.envT -= dt) <= 0) this.refreshEnv(); void R; this.draw(t);
    this.quality(dt);
  }
  /** Joints, motors, gravity. */
  private mount(dt: number) {
    const R = this.rig; if (!R.nodes) { this.sound.slew(0); return; }
    if (R.equatorial) {
      const h = R.headSpec!, T = R.raTorque(); let want = 0, want2 = 0;
      if (this.mode === 'balance') { const k = R.raTolerance; want = Math.abs(T) < k ? 0 : clamp((T - Math.sign(T) * k * 0.7) / (h.slip * 0.8), -1, 1) * 0.5; const D = R.decTorque(), kd = R.decTolerance; want2 = Math.abs(D) < kd ? 0 : -clamp((D - Math.sign(D) * kd * 0.7) / (kd * 5), -1, 1) * 0.42; }
      else if (R.slipping && R.scope) { want = T > 0 ? Math.PI * 0.97 - (R.a + Math.PI / 2) : -0.0; if (T > 0 && R.flopped === 0) { R.flopped = 1; this.sound.flop(); this.shake = 1; } } if (!R.slipping) R.flopped = 0;
      this.swingV += ((want - R.swing) * (R.flopped ? 14 : 9) - this.swingV * (R.flopped ? 1.9 : 2.6)) * dt; R.swing += this.swingV * dt; this.dswingV += ((want2 - R.dswing) * 9 - this.dswingV * 2.6) * dt; R.dswing += this.dswingV * dt; if (Math.abs(R.swing) + Math.abs(this.swingV) < 1e-5 && !want) R.swing = this.swingV = 0; if (this.mode !== 'balance' && Math.abs(R.dswing) < 1e-4) R.dswing = this.dswingV = 0;
      if (this.mode === 'balance') { const e = 1 - Math.exp(-dt * 5); R.a += (0 - R.a) * e; R.d += (-40 * DEG - R.d) * e; }
      else if (R.scope && !R.slipping && !this.paused && this.mode !== 'grab' && !this.goto) { // sidereal drive: poor balance makes it hunt and lag
        this.strainPh += dt; const s = R.strain, wob = s > 0.02 ? 1 - s * (0.45 + 0.9 * Math.sin(this.strainPh * 0.9) * Math.sin(this.strainPh * 0.37)) : 1; R.a -= SIDEREAL * dt * this.rate * wob; if (R.a < -194 * DEG) this.say('The mount cannot turn any further. Point it again'); }
      if (this.mode !== 'balance' && this.mode !== 'grab' && !this.goto && !R.scope) { const e = 1 - Math.exp(-dt * 3); R.a += (-90 * DEG - R.a) * e; R.d += -R.d * e; }
    } else { R.swing = R.dswing = 0; }
    let v = 0; if (this.goto) { const g = this.goto, m = 5 * DEG * 6, stp = (c: number, w: number) => { const q = w - c, s = Math.min(Math.abs(q), Math.min(m, Math.abs(q) * 3 + 0.0006) * dt); v = Math.max(v, s / dt / m); return c + Math.sign(q) * s; }; if (this.target && R.equatorial) { const s = R.solve(this.targetDir(this.target), true); if (s) this.goto = s; } R.a = stp(R.a, g.a); R.d = stp(R.d, g.d); if (Math.abs(R.a - g.a) + Math.abs(R.d - g.d) < 2e-6) { this.goto = null; this.sound.click(); if (this.target) this.say(R.polarError() > 0.5 * DEG ? 'The mount missed, because it is not polar aligned' : `Pointing at ${this.target.name}`); } }
    if (R.equatorial) this.sound.slew(this.goto ? v : Math.min(0.3, this.slewV.length() * 0.3)); else this.sound.slew(0); R.pose(); this.shake *= Math.exp(-dt * 2.4);
  }
  private dt = 0.016; private expo = 1.9; private swingV = 0; private dswingV = 0;
  private axis2() { const k = this.keys; return V((k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)); }
  private control(dt: number) {
    const k = this.keys, R = this.rig, fast = k.has('ShiftLeft') || k.has('ShiftRight'), x = this.axis2(), m = this.mode; if (['walk', 'grab', 'chair'].includes(m) || m === 'level' || m === 'balance') { if (m !== 'level' && m !== 'balance') { this.yaw -= this.look.x; this.pitch = clamp(this.pitch - this.look.y, -1.5, 1.55); } }
    if (m === 'walk') {
      const mass = this.held ? PART[this.held].mass : 0, sp = (fast ? 3.9 : 2.1) * (mass > 8 ? lerp(1, 0.42, clamp((mass - 8) / 16)) : 1), f = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = V(-f.z, 0, f.x), w = f.multiplyScalar(x.y).add(r.multiplyScalar(x.x)); if (w.lengthSq() > 1) w.normalize(); w.multiplyScalar(sp); this.vel.lerp(w, 1 - Math.exp(-dt * 11)); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.collide(); const g = this.yard.ground(this.pos.x, this.pos.z); this.pos.y += (g - this.pos.y) * (1 - Math.exp(-dt * 13));
      const v = Math.hypot(this.vel.x, this.vel.z), b0 = this.bob; this.bob += v * dt * 1.35; if (Math.floor(this.bob) !== Math.floor(b0) && v > 0.4) this.sound.step(g > 0.02);
    } else if (m === 'level') { const s = (fast ? 0.35 : 1.3) * DEG * dt; R.tiltZ += x.x * s; R.tiltX -= x.y * s; const l = R.tiltAngle, mx = 3.4 * DEG; if (l > mx) { R.tiltX *= mx / l; R.tiltZ *= mx / l; } R.pose(); }
    else if (m === 'balance') { const h = R.headSpec; if (!h) return; R.weightPos = clamp(R.weightPos - x.x * dt * (fast ? 0.025 : 0.09), h.bar[0], h.bar[1]); R.slide = clamp(R.slide + x.y * dt * (fast ? 0.012 : 0.045), -0.13, 0.13); }
    else if (m === 'polar') { const s = (fast ? 0.05 : 0.42) * DEG * dt; R.polarAz = clamp(R.polarAz + x.x * s / Math.cos(40 * DEG), -8 * DEG, 8 * DEG); R.polarAlt = clamp(R.polarAlt - x.y * s, -8 * DEG, 8 * DEG); R.pose(); }
    else if (m === 'grab') { const p = R.solve(V(0, 0, -1).applyQuaternion(this.cam.quaternion)); if (p) { const e = 1 - Math.exp(-dt * 4.5), mx = 1.6 * dt; R.setAngles(R.a + clamp((p.a - R.a) * e, -mx, mx), R.d + clamp((p.d - R.d) * e, -mx, mx)); } }
    else if (m === 'eyepiece' || m === 'finder') this.steer(dt, x, fast);
  }
  /** Moving the picture: keys and drags always go the way you see, whatever the optics have flipped. */
  private steer(dt: number, x: THREE.Vector3, fast: boolean) {
    const R = this.rig, o = this.optic(); if (!o) return; const fld = o.field * DEG, fx = o.flip === 'none' ? 1 : -1, fy = o.flip === 'invert' ? -1 : 1;
    if (this.mode === 'finder' && fast) { const s = Math.min(fld, 6 * DEG) * 0.16 * dt; R.finderX = clamp(R.finderX + x.x * fx * s, -4 * DEG, 4 * DEG); R.finderY = clamp(R.finderY + x.y * fy * s, -4 * DEG, 4 * DEG); if (x.lengthSq()) this.progress.finderAligned = Math.hypot(R.finderX, R.finderY) < (R.finder === 'finder850' ? 0.16 : 0.35) * DEG; return; }
    const w = new THREE.Vector2(x.x, x.y).multiplyScalar(Math.min(fld, 12 * DEG) * (fast ? 0.1 : 0.42)); this.slewV.lerp(w, 1 - Math.exp(-dt * (R.equatorial ? 9 : 4))); const g = 1 / this.optics.ppr, mx = this.slewV.x * dt - this.drag.x * this.dpr * g, my = this.slewV.y * dt + this.drag.y * this.dpr * g;
    if (Math.abs(mx) + Math.abs(my) > 1e-9 && (x.lengthSq() || this.slewV.length() > fld * 0.004 || this.drag.lengthSq())) { this.goto = null; if (!R.slipping) R.nudge(mx * fx, my * fy); if (R.simple) this.shake = Math.max(this.shake, 0.35); }
    if (this.mode === 'eyepiece' && this.wheel) { R.focus = clamp(R.focus - this.wheel * (fast ? 0.06 : 0.45) * Math.max(0.35, (R.spec!.focal / R.spec!.aperture) / 9), -16, 16); this.shake = Math.max(this.shake, R.simple ? 0.5 : 0.22); }
  }
  private collide() {
    const r = 0.27, p = this.pos; for (const b of this.yard.colliders) { const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= r) continue; if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], i = e.indexOf(Math.min(...e)); if (i === 0) p.x = b.x0 - r; else if (i === 1) p.x = b.x1 + r; else if (i === 2) p.z = b.z0 - r; else p.z = b.z1 + r; } }
    const blob = (x: number, z: number, R: number) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1e-3; if (d < R) { p.x = x + dx / d * R; p.z = z + dz / d * R; } }; if (this.rig.base) blob(0, 0, 0.62); for (const [id, R] of [['tripod', 0.56], ['heavyTripod', 0.6], ['dobBase', 0.45], ['dob', 0.34]] as const) if (this.held !== id && !this.rig.parts().includes(id)) blob(this.homes[id].pos.x, this.homes[id].pos.z, R);
  }
  private carry(dt: number) {
    const g = this.models[this.held].group, k = PART[this.held].kind, big = k === 'base' || k === 'head' || this.held === 'sct14' || this.held === 'dob', q = big ? new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.yaw) : this.cam.quaternion, o = k === 'base' ? V(0.12, this.held === 'dobBase' ? -0.98 : -1.2, -1.15) : big ? V(0.24, -0.62, -1.0) : k === 'scope' ? V(0.24, -0.34, -0.78) : k === 'weight' ? V(0.2, -0.24, -0.55) : V(0.11, -0.12, -0.34);
    const w = o.applyQuaternion(q).add(this.cam.position); w.y += Math.sin(this.bob * Math.PI * 2) * 0.006 * Math.min(1, this.vel.length()); this.heldPos.lerp(w, 1 - Math.exp(-dt * 16)); if (this.heldPos.distanceTo(w) > 2) this.heldPos.copy(w); g.position.copy(this.heldPos); const turn = k === 'scope' ? 1.15 : k === 'weight' ? 0.4 : k === 'eyepiece' || k === 'barlow' ? 0.3 : 0.5, tq = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(k === 'mask' ? 0.2 : k === 'eyepiece' ? 0.35 : k === 'filter' ? 1.1 : 0.06, turn, 0))); g.quaternion.slerp(tq, 1 - Math.exp(-dt * 14)); g.updateMatrixWorld(true);
  }
  private pointer(dt: number) { const on = this.laser && !!this.target && this.mode !== 'eyepiece' && this.mode !== 'polar' && this.mode !== 'title'; this.beam.visible = on; if (!on) return; const d = this.targetDir(this.target!); this.beamDir.lerp(d, 1 - Math.exp(-dt * 6)).normalize(); const q = this.mode === 'finder' ? V(0.7, 1.1, 0.8) : V(0.17, -0.2, -0.3).applyQuaternion(this.cam.quaternion).add(this.cam.position); this.beam.position.copy(q); this.beam.quaternion.setFromUnitVectors(V(0, 1, 0), this.beamDir); }

  /** Night vision, headlamp and the neighbour's floodlight. */
  private eyes(dt: number) {
    const Y = this.yard, title = this.mode === 'title'; const room = Y.house.roomAt(this.pos.x, this.pos.z), inside = !title && !this.optical && ((Y.shed === 2 && Y.inShed(this.pos.x, this.pos.z)) || (!!room && (Y.on[room] === 1 || (room === 'living' && Y.on.kitchen === 1) || (room === 'kitchen' && Y.on.living === 1)))), white = this.headlamp === 2 || inside; if (white) this.whiteT += dt; else if (this.whiteT > 0) { if (Y.stray > 0.5) this.whiteT = 0; else this.blind(); } const stray = clamp(Y.stray + (white ? 1 : 0)); const goal = title ? 0.75 : clamp(1 - stray * 1.25) * (1 - this.dazzle);
    this.adapt += (goal - this.adapt) * (1 - Math.exp(-dt * (goal > this.adapt ? 1 / 11 : 2.2))); this.dazzle = Math.max(0, this.dazzle - dt / 60); this.progress.adapted = this.adapt; const lit = Y.litNames; this.progress.lit = lit; this.progress.lightsOut = !lit.length; this.torch.intensity += ((this.headlamp === 2 ? 34 : this.headlamp === 1 ? 5 : 0) - this.torch.intensity) * (1 - Math.exp(-dt * 20));
    if (!title && !this.paused && this.lesson.id !== 'first') { this.neighbourT -= dt; if (this.neighbourT < 0 && !this.neighbourOn) { this.neighbourOn = 7; Y.on.flood = 1; this.sound.thunk(); } if (this.neighbourOn > 0 && (this.neighbourOn -= dt) <= 0) { this.neighbourOn = 0; Y.on.flood = 0; this.sound.click(); if (!this.optical) this.dazzle = Math.max(this.dazzle, 0.4); this.neighbourT = 240 + Math.random() * 260; } } this.owlT -= dt; if (this.owlT < 0) { this.sound.owl(); this.owlT = 80 + Math.random() * 160; }
  }
  private nakedView() { const a = this.adapt, ml = this.sky.moonlight, s = this.yard.stray; return { ...NAKED, pxPerRad: this.pipe.h / 2 / Math.tan(this.cam.fov * DEG / 2), limit: lerp(3.7, 6.3, a) - ml * 0.7 - this.dazzle * 1.6, starGain: 0.16, sky: 1 + s * 0.35, milky: 0.4 * Math.pow(a, 1.4) * (1 - 0.72 * ml) * (1 - this.dazzle), deep: 0.05 * a, psf: 0.72 * this.dpr ** 0.5 * (this.pipe.h / 900) ** 0.5, halo: 1.5 * this.pipe.h / 900, moon: 11 }; }

  private camera(dt: number) {
    const c = this.cam, R = this.rig, m = this.mode; let p = V(), q = new THREE.Quaternion(), fov = 62; const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'), lookAt = (a: THREE.Vector3, b: THREE.Vector3, up = V(0, 1, 0)) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(a, b, up));
    if (m === 'title') { const a = 0.55 + Math.sin(this.time * 0.035) * 0.35; p.set(Math.sin(a) * 2.9, 0.95, Math.cos(a) * 2.9 - 5.4 + 5.2); p = V(Math.sin(a) * 1.5 + 0.5, 0.72, -2.5 + Math.cos(a) * 0.4); q = lookAt(p, V(1.0, 1.72, 0.2)); fov = 58; }
    else if (m === 'level') { const v = R.base ? (this.models[R.base].extra.view as THREE.Object3D) : null; if (v) { p.setFromMatrixPosition(v.matrixWorld); const b = this.models[R.base].extra.bubble as THREE.Object3D, bp = V(); v.parent!.localToWorld(bp.set(0, b.position.y, v.position.z - 0.05)); q = lookAt(p, bp, V(0, 0, -1)); } fov = 50; }
    else if (m === 'balance') { const k = R.head === 'heavyEq' ? 1.35 : 1; p.set(1.35 * k, 1.5, 1.35 * k); q = lookAt(p, V(0.08, 1.12, 0)); fov = 58; }
    else if (this.optical) { const o = m === 'eyepiece' ? R.eyeFrame() : m === 'finder' ? (this.models[R.finder]?.extra.eye as THREE.Object3D) : R.nodes?.polar; if (o) { o.getWorldPosition(p); const d = m === 'eyepiece' ? V(0, -1, 0).transformDirection(o.matrixWorld) : m === 'finder' ? R.finderPointing()!.dir : R.polarAxis(); q = lookAt(p, p.clone().add(d), Math.abs(d.y) > 0.98 ? V(0, 0, -1) : V(0, 1, 0)); if (this.camT < 0.7) p.addScaledVector(d, -0.05); } }
    else { p.copy(this.pos); const sit = m === 'chair'; if (sit) p.set(this.chairAt.x, 0, this.chairAt.z); this.eyeH += ((sit ? 0.98 : 1.58) - this.eyeH) * (1 - Math.exp(-dt * 6)); p.y += this.eyeH + Math.sin(this.bob * Math.PI * 2) * 0.013 * Math.min(1, this.vel.length() / 2); q.setFromEuler(e); fov = m === 'chair' && this.rmb ? 32 : this.rmb && m === 'walk' ? 34 : 62; }
    this.camT = Math.min(1, this.camT + dt / (this.optical ? 0.62 : 0.5)); const t = this.camT, s = t * t * (3 - 2 * t); if (t < 1) { p.lerpVectors(this.camFrom.p, p, s); q.slerpQuaternions(this.camFrom.q, q, s); }
    c.position.copy(p); c.quaternion.copy(q); c.fov += (fov - c.fov) * (1 - Math.exp(-dt * 10)); c.aspect = this.pipe.w / this.pipe.h; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  /** The optical system you are looking through, from the parts actually fitted. */
  optic(): Optic | null {
    const R = this.rig, y = this.yard.stray, base = { seeing: this.seeing, stray: y * 0.8, adapted: clamp(this.adapt * (1 - this.dazzle) + 0.25 * (1 - y)), uhc: false, moonFilter: false, capped: false, bahtinov: false, focusError: 0, obstruction: 0, spikes: false };
    if (this.mode === 'polar') return { ...base, aperture: 24, focal: 120, power: 6, field: 7, apparent: 58, flip: 'invert' }; if (this.mode === 'finder' && R.finder) { const f = FINDERS[R.finder]; return { ...base, aperture: f.aperture * (f.power === 1 ? 1.15 : 1), focal: 200, power: f.power, field: f.field, apparent: f.apparent, flip: R.finder === 'finder850' ? 'invert' : 'none' }; } const s = R.spec; if (!s || !R.ready) return null;
    return { ...base, aperture: s.aperture, focal: s.focal, power: R.power, field: R.field, apparent: EYEPIECES[R.eyepiece as EyepieceId].afov, flip: s.flip, obstruction: s.obstruction, spikes: s.spikes, focusError: R.focusError, uhc: R.filter === 'uhcFilter', moonFilter: R.filter === 'moonFilter', capped: R.capOn, bahtinov: R.mask };
  }
  private frameN = 0; private stillN = 0;
  private draw(t: number) {
    // shadows only need redrawing at full rate while something other than the leaves is moving
    const busy = !!this.held || this.tweens.length > 0 || !!this.goto || ['grab', 'balance', 'title'].includes(this.mode) || Math.abs(this.swingV) > 1e-3; this.frameN++; if (busy) this.stillN = 12; this.yard.house.doorMoving && (this.stillN = 12); if (this.stillN > 0 && this.frameN % 2 === 0) { this.stillN--; this.yard.touchShadows(); } if (busy || this.frameN % 5 === 0) this.r.shadowMap.needsUpdate = true;
    if (this.torch.intensity > 0.05) this.torch.shadow.needsUpdate = true;
    const P = this.pipe, R = this.rig; this.fade = Math.max(0, this.fade - 0.045); P.dazzle = 0; this.sky.chart.visible = this.settings.constellations && !this.optical; const through = this.optical && this.camT >= 0.72; if (this.optical && !through) this.fade = Math.max(this.fade, clamp((this.camT - 0.45) / 0.25));
    this.yard.grass.update(this.cam.position, this.settings.quality === 'low' ? 0.45 : 1);
    if (!through) { const ml = this.sky.moonlight, dark = lerp(3.4, 2.3, ml); const room = this.yard.house.roomAt(this.pos.x, this.pos.z), litRoom = room && this.mode !== 'title' && (this.yard.on[room] || (room === 'living' && this.yard.on.kitchen) || (room === 'kitchen' && this.yard.on.living)); this.expo += ((litRoom ? 1.35 : lerp(1.9, dark, this.adapt)) - this.expo) * (1 - Math.exp(-this.dt * 1.6)); P.exposure = this.expo; P.air = this.yard.glows(!room); P.hazeDensity = room ? 0 : 0.012; P.haze.set(0.0045, 0.0065, 0.011).multiplyScalar(0.6 + ml * 1.6 + this.yard.stray * 0.8); P.purkinje = this.headlamp ? 0 : this.adapt * 0.8; P.fadeOut = this.fade; P.outline = this.hover && this.settings.help !== 'purist' ? this.hover.objs : []; this.sky.prepare(this.cam, this.nakedView(), P.w, P.h); P.render(this.scene, this.cam, t); this.reticle.clear(); return; }
    const o = this.optic(), O = this.optics; if (!o) { this.leave(); return; } if (this.camT > 0.72 && this.camT < 0.78) this.fade = 1; const pt = this.mode === 'polar' ? (() => { const d = R.polarAxis(), e = V().setFromMatrixPosition(R.nodes!.polar!.matrixWorld); return { dir: d, up: V(0, 1, 0), eye: e }; })() : this.mode === 'finder' ? R.finderPointing()! : R.pointing()!; if (this.mode === 'finder') pt.up = Math.abs(pt.dir.y) > 0.985 ? pt.up : V(0, 1, 0);
    this.lean += ((this.rmb ? 3.4 : 1.12) - this.lean) * 0.14; O.lean = this.lean; O.fade = this.fade; if (this.mode === 'eyepiece' && !o.capped) O.drift.set(Math.sin(t * 0.61) * 0.05 + Math.sin(t * 1.7) * 0.018, Math.cos(t * 0.53) * 0.045); else O.drift.set(0, 0);
    if (this.shake > 0.01 && this.mode !== 'polar') { const a = this.shake * o.field * DEG * (R.simple ? 0.011 : 0.005); const r = pt.dir.clone().cross(pt.up); pt.dir.addScaledVector(r, Math.sin(t * 31) * a).addScaledVector(pt.up, Math.cos(t * 26) * a).normalize(); }
    O.aim(o, pt.eye.addScaledVector(pt.dir, 0.05), pt.dir, pt.up); const held = this.held ? this.models[this.held].group : null; R.root.visible = false; if (held) held.visible = false; O.render(this.scene, this.sky, o, pt.dir, t); R.root.visible = true; if (held) held.visible = true;
    const a = 1 - this.fade; if (this.mode === 'polar') { const P0 = this.sky.eph.toWorld(POLARIS.clone()), rt = V(1, 0, 0), up = rt.clone().cross(POLE), k = O.ppr; this.reticle.polar(O.radius * 0.97, POLARIS_R(P0) * k, -P0.dot(rt) * k, -P0.dot(up) * k, a * 0.85); } else if (this.mode === 'finder') { if (R.finder === 'finder850') this.reticle.cross(O.radius, a * 0.8); else if (R.finder === 'redDot') this.reticle.dot(a); else this.reticle.bullseye(O.ppr * DEG, a * 0.85); } else this.reticle.clear();
    this.observe(o, pt.dir);
  }
  /** Writes an object in the notebook once you have held a decent view of it for a moment. */
  private observe(o: Optic, dir: THREE.Vector3) {
    if (this.mode !== 'eyepiece' || this.paused || o.capped || o.bahtinov) { this.logT = 0; return; } const blur = Math.abs(o.focusError) / (o.focal / o.aperture) / o.focal / DEG * 3600; let hit: Target | null = null, best = 1;
    for (const t of TARGETS) { const w = this.targetDir(t); if (w.y < 0.03) continue; const a = w.angleTo(dir) / DEG, lim = Math.max(o.field * 0.36, 0.02); if (a > lim || a / lim > best) continue; const m = t.body ? this.sky.eph.bodies.get(t.body)!.mag : t.mag, dim = ['galaxy', 'nebula', 'globular', 'planetary'].includes(t.kind); if (m > limitMag(o) - (dim ? 3.2 : 1)) continue; if (dim && this.adapt < 0.45 && m > 5) continue; if (blur > Math.max(9, 120 / o.power * 9)) continue; if (['Jupiter', 'Saturn', 'Mars', 'M57', 'NGC7662'].includes(t.id) && o.power < 28) continue; best = a / lim; hit = t; }
    if (!hit || this.progress.logged.has(hit.id)) { this.logT = 0; return; } this.logT += this.dt; if (this.logT > 2.4) { this.logT = 0; this.progress.logged.add(hit.id); store.set('log', [...this.progress.logged]); this.sound.logged(); this.say(`You saw ${hit.name}. It is now in your notebook`, 6); this.onLogged(hit); this.onChange(); }
  }
  private prompt(dt: number) {
    const K = (k: string) => `<kbd>${k}</kbd>`; this.noteT -= dt; this.hintT -= dt; let h = ''; const R = this.rig, m = this.mode; if (m === 'title' || this.paused) { this.onPrompt(''); return; }
    const tab = this.note.startsWith('Press Tab'); const sig = this.hover ? this.hover.acts.map((a) => a.label).join() + (this.hover.note ?? '') : ''; if (sig !== this.sig) { this.sig = sig; if (sig && this.noteT < this.noteLen - 1.1) this.noteT = 0; } if (this.noteT > 0 && !(tab && (this.hover || m !== 'walk')) && !(this.hover && this.noteT < this.noteLen - 2.4)) h = this.note.replace('Press Tab', `Press ${K('Tab')}`);
    else if (m === 'walk' && this.hover) { const a = this.hover.acts.map((x, i) => `${i ? '' : 'Press '}${K(x.key)} to ${x.label}`).join(', '); h = this.hover.note ?? a; }
    else if (m === 'level') h = `Press ${K('W')}${K('A')}${K('S')}${K('D')} to centre the bubble, ${K('E')} when it is level`;
    else if (m === 'balance') h = `Press ${K('A')}${K('D')} to slide the weights, ${K('W')}${K('S')} to slide the telescope, ${K('E')} when both stay level`;
    else if (m === 'polar') h = `Press ${K('W')}${K('A')}${K('S')}${K('D')} to move Polaris into the small circle, ${K('E')} when it is there`;
    else if (m === 'grab') h = `Look where you want to point, then press ${K('E')} to let go`; else if (m === 'chair') h = this.hintT > 4 ? `Press ${K('E')} to stand up` : '';
    else if (m === 'eyepiece' && R.capOn && this.hintT < 4) h = 'You see nothing. The dust cap is still on'; else if (this.hintT > 0) h = m === 'finder' ? `Press ${K('W')}${K('A')}${K('S')}${K('D')} to move, ${K('Shift')} with them to line up the finder, ${K('F')} for the eyepiece, ${K('E')} to step back` : m === 'eyepiece' ? `Press ${K('W')}${K('A')}${K('S')}${K('D')} to move, scroll to focus, hold right mouse to look closer, ${K('E')} to step back` : '';
    this.onPrompt(h);
  }

  // ---- display ----------------------------------------------------------------------------------
  private get dpr() { return Math.min(2, devicePixelRatio || 1) * this.scale; }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(1); const W = Math.max(320, Math.round(w * this.dpr)), H = Math.max(200, Math.round(h * this.dpr)); this.r.setSize(W, H, false); this.pipe.resize(W, H); this.optics.resize(W, H); this.reticle.resize(W, H); }
  applyQuality() { const q = this.settings.quality; this.pipe.ao = q !== 'low'; const s = q === 'high' ? 1 : q === 'medium' ? 0.8 : q === 'low' ? 0.6 : this.scale; if (s !== this.scale) { this.scale = s; this.resize(); } }
  /** Trades resolution for a steady frame rate when quality is set to auto. */
  private quality(dt: number) { if (this.settings.quality !== 'auto') return; this.ft = lerp(this.ft, dt * 1000, 0.05); if (++this.ftN < 90) return; this.ftN = 0; const s = this.scale; if (this.ft > 24 && s > 0.5) this.scale = Math.max(0.5, s * 0.86); else if (this.ft < 17.5 && s < 1) this.scale = Math.min(1, s * 1.08); if (s !== this.scale) this.resize(); }
  altAz(t: Target) { return Ephemeris.altAz(this.targetDir(t)); }
}
const DOORWAY = new THREE.Box3(V(-1.85, 0.36, -10.16), V(-0.15, 2.5, -10.02));
const POLARIS_R = (p: THREE.Vector3) => p.angleTo(POLE);
