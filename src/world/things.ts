import { fridgeNotes } from './interiors';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Kit, box, cyl, metricUV, rbox } from '../core/kit';
import type { House, LightId, RoomId } from './house';

/** Something in the house you can use with one key. */
export interface Thing { room?: RoomId; objs: THREE.Object3D[]; label: () => string; use: () => void; reach?: number }
export interface Seat { x: number; z: number; seat: number; yaw: number; label: string; at: THREE.Vector3; r: number; lie: boolean }
export type Noise = { hz: number; decay?: number; slide?: number; gain?: number } | 'jingle' | 'ratchet' | 'knock' | 'rustle' | 'cupboard' | 'cupboard-shut' | 'drawer' | 'drawer-shut' | 'fridge' | 'fridge-shut' | 'door' | 'doorshut' | 'locked' | 'tap' | 'knob' | 'flush' | 'lid' | 'toast' | 'pop' | 'squeak' | 'cloth' | 'blind' | 'key' | 'spin';
interface Mover { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; turn: boolean; to: number; t: number; open: boolean; speed: number; from: number }

const D = Math.PI / 180, loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), files = new Map<string, Promise<THREE.Group>>(), jobs: Promise<unknown>[] = [];
/** Loads one model from public/models, once. */
export const model = (file: string) => { let p = files.get(file); if (!p) { p = loader.loadAsync(import.meta.env.BASE_URL + 'models/' + file).then((g) => g.scene); files.set(file, p); } return p; };
export const modelsReady = () => Promise.all(jobs);

const GLASS = {
  name: 'glass', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uShut: { value: 1 } },
  vertexShader: /* glsl */ `uniform mat4 textureMatrix; attribute float aD; varying vec4 vM; varying vec3 vP; varying float vD;
void main(){ vM = textureMatrix*vec4(position,1.0); vD = aD; vec4 w = modelMatrix*vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform float uShut; varying vec4 vM; varying vec3 vP; varying float vD;
void main(){ vec3 v = normalize(cameraPosition-vP); float f = 0.04+0.96*pow(1.0-abs(v.z),5.0); vec2 uv = vM.xy/vM.w;
 vec3 c = texture2D(tDiffuse,uv).rgb*f+texture2D(tDiffuse,uv+vec2(0.0028,0.0016)).rgb*f*(1.0-f)*(1.0-f); gl_FragColor = vec4(c*mix(1.0,uShut,vD),0.0); }`,
};
/** Everything in the house that opens, turns, runs or can be sat on. */
export class Things {
  animations: ((dt: number) => void)[] = [];
  list: Thing[] = []; seats: Seat[] = []; inner = [1, 1, 1]; fridge = 0; clock?: THREE.Object3D; onNoise: (n: Noise, at: THREE.Vector3) => void = () => {}; onMove = () => {};
  glowPaint = new THREE.MeshBasicMaterial({ color: 0 }); running = new Map<string, THREE.Vector3>();
  private movers: Mover[] = []; private innerDoors: Mover[] = []; private cloths: { id: keyof House['cover']; sides: THREE.Object3D[]; w: number; half: number }[] = []; private shade?: { cloth: THREE.Object3D; bar: THREE.Object3D; y: number; h: number };
  private charge = 0.7; private spin = 0; private squash = 0; private ball?: THREE.Object3D; private ducky?: THREE.Object3D; private water: { o: THREE.Mesh; id: string }[] = []; private flames: { o: THREE.Mesh; on: boolean; t: number }[] = []; private toastT = -1; private toastM?: Mover;
  private canvas = typeof document === 'undefined' ? null : document.createElement('canvas'); private screenTex = new THREE.CanvasTexture(this.canvas as HTMLCanvasElement); private screenMat = new THREE.MeshBasicMaterial({ color: 0x050608, map: this.screenTex }); screen = false; private screenT = 0; screenAt = new THREE.Vector3();
  constructor(private H: House) { if (this.canvas) { this.canvas.width = 640; this.canvas.height = 368; } this.screenTex.colorSpace = THREE.SRGBColorSpace; }

  /** Adds a scanned model, lit by its room. */
  prop(room: RoomId, name: string, x: number, y: number, z: number, ry: number, s = 1, tall = 1, done?: (o: THREE.Object3D) => void) {
    jobs.push(model(`props/${name}.glb`).then((src) => { const g = src.clone(true); g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = this.H.adopt(room, m.material as THREE.MeshStandardMaterial); }); g.position.set(x, y, z); g.rotation.y = ry; g.scale.set(s, s * tall, s); this.H.furnishings(room).add(g); done?.(g); }));
  }
  seat(x: number, z: number, seat: number, yaw: number, label: string, at: THREE.Vector3, r: number, lie = false) { this.seats.push({ x, z, seat, yaw, label, at, r, lie }); }
  private mover(o: THREE.Object3D, axis: Mover['axis'], turn: boolean, to: number, speed = 7): Mover { const m = { o, axis, turn, to, t: 0, open: false, speed, from: turn ? o.rotation[axis] : o.position[axis] }; this.movers.push(m); return m; }
  private at(o: THREE.Object3D) { return new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); }
  private toggle(objs: THREE.Object3D[], m: Mover, name: string, noise: [Noise, Noise], verbs = ['open', 'close']) { this.list.push({ objs, label: () => `${verbs[m.open ? 1 : 0]} the ${name}`, use: () => { m.open = !m.open; this.onNoise(noise[m.open ? 0 : 1], this.at(objs[0])); } }); }

  door(g: THREE.Object3D, i: number, _r: RoomId) { const m = this.mover(g, 'y', true, -1.72, 5); m.open = true; m.t = 1; this.innerDoors[i] = m; this.toggle([g], m, 'door', ['door', 'doorshut']); }
  front(g: THREE.Object3D) { this.list.push({ objs: [g], label: () => 'try the front door', use: () => this.onNoise('locked', this.at(g)) }); }
  curtain(id: 'living' | 'bed' | 'den', sides: THREE.Object3D[], w: number, half: number, at: THREE.Vector3) { this.cloths.push({ id, sides, w, half }); this.list.push({ objs: sides, label: () => `${this.shut[id] ? 'open' : 'close'} the curtains`, use: () => { this.shut[id] = !this.shut[id]; this.onNoise('cloth', at); } }); }
  shut = { kitchen: false, living: false, bed: false, den: false };
  /** A roller blind over the kitchen window. */
  blind([a, b, y0, y1]: [number, number, number, number], z: number) {
    const w = b - a + 0.1, h = y1 - y0 + 0.16, x = (a + b) / 2, top = y1 + 0.13, zz = z - 0.13, M = (n: string) => this.H.paint('kitchen', n), g = new THREE.Group(), k = new Kit(), c = new Kit(), e = new Kit();
    k.add(M('linen'), cyl(0.03, 0.03, w, 24), 0, top, 0, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) k.add(M('white'), rbox(0.012, 0.075, 0.12, 0.004), s * (w / 2 + 0.008), top, 0.035); for (const s of [0, 0.022]) k.add(M('white'), cyl(0.0022, 0.0022, 0.8, 6), w / 2 + 0.024, top - 0.4, -0.012 + s);
    c.add(M('linen'), metricUV(box(w - 0.03, 1, 0.003), 0.25), 0, -0.5, 0.028); e.add(M('white'), rbox(w - 0.03, 0.026, 0.014, 0.005), 0, 0, 0.028);
    const cloth = c.build(false), bar = e.build(false); cloth.position.y = top; g.add(k.build(false), cloth, bar); g.position.set(x, 0, zz); this.H.group.add(g); this.shade = { cloth, bar, y: top, h };
    // the glass is part of it, so you can pull it down by looking at the window
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); pad.rotation.y = Math.PI; pad.position.set(0, top - 0.24, 0); g.add(pad);
    this.list.push({ objs: [g], label: () => `pull the blind ${this.shut.kitchen ? 'up' : 'down'}`, reach: 2.4, use: () => { this.shut.kitchen = !this.shut.kitchen; this.onNoise('blind', new THREE.Vector3(x, y1, z)); } });
  }
  /** A real mirror. It draws the room again, so it only works from inside its own room and once a frame. */
  mirror(room: RoomId, g: THREE.BufferGeometry, x: number, y: number, z: number, ry: number, also: RoomId = room, shader?: object, size = 576) {
    if (typeof document === 'undefined') return; const r = new Reflector(g, { textureWidth: size, textureHeight: size, color: 0xe4eae8, multisample: 4, ...(shader ? { shader } : {}) }), draw = r.onBeforeRender; r.position.set(x, y, z); r.rotation.y = ry; this.H.group.add(r); let frame = -1;
    // The mirror only sees a small part of the reflected frustum. Crop the
    // projection to its four corners before Three builds the reflection camera.
    g.computeBoundingBox();
    const bounds = g.boundingBox!, clip = new THREE.Matrix4(), point = new THREE.Vector3();
    const camera = new THREE.PerspectiveCamera();
    r.onBeforeRender = (...a) => {
      const V = this.viewer, eye = a[2];
      if (eye !== V.cam || V.frame === frame || (V.room !== room && V.room !== also && !this.throughDoor(room, eye.position, r.position))) return;
      frame = V.frame;
      clip.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).multiply(r.matrixWorld);
      let l = 1, b = 1, right = -1, top = -1;
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) {
        point.set(x, y, 0).applyMatrix4(clip);
        if (point.z > 1) { l = b = -1; right = top = 1; break; }
        l = Math.min(l, point.x); right = Math.max(right, point.x);
        b = Math.min(b, point.y); top = Math.max(top, point.y);
      }
      l = Math.max(-1, l - 0.01); right = Math.min(1, right + 0.01);
      b = Math.max(-1, b - 0.01); top = Math.min(1, top + 0.01);
      if (right <= l || top <= b) return;
      camera.copy(eye as THREE.PerspectiveCamera, false);
      const sx = 2 / (right - l), sy = 2 / (top - b);
      clip.makeScale(sx, sy, 1).setPosition(-sx * (right + l) / 2, -sy * (top + b) / 2, 0);
      camera.projectionMatrix.premultiply(clip);
      a[2] = camera;
      V.show(true); draw.apply(r, a); V.show(false);
    };
    return r;
  }
  /** Can you see `at`, inside a back room, through that room's open door? */
  private throughDoor(room: RoomId, eye: THREE.Vector3, at: THREE.Vector3) { const i = ['bed', 'bath', 'den'].indexOf(room); if (i < 0 || eye.z < -14 || this.inner[i] < 0.05) return false; const x = eye.x + (at.x - eye.x) * (-14 - eye.z) / (at.z - eye.z), [a, b] = [[-3.65, -2.75], [-1.15, -0.25], [1.55, 2.45]][i]; return x > a - 0.35 && x < b + 0.35; }
  private panes: { r: Reflector; rooms: RoomId[] }[] = [];
  /** What the window glass shows you from indoors: the lit room, its lamps and you, once off each face of the glass. */
  glass(rooms: [RoomId, RoomId?], holes: { x: number; y: number; w: number; h: number; back?: number; door?: boolean }[], z: number, ry: number) {
    const s = ry ? -1 : 1, g = mergeGeometries(holes.map((o) => { const p = new THREE.PlaneGeometry(o.w, o.h).translate(o.x * s, o.y, -(o.back ?? 0)); p.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(4).fill(o.door ? 1 : 0), 1)); return p; }))!;
    const r = this.mirror(rooms[0], g, 0, 0, z, ry, rooms[1] ?? rooms[0], GLASS, 1024); if (!r) return;
    Object.assign(r.material as THREE.ShaderMaterial, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.panes.push({ r, rooms: rooms.filter(Boolean) as RoomId[] });
  }
  /** `shut` is 1 while the back doors are closed. Their glass only lines up with the windows then. */
  glassUpdate(shut: number) { for (const { r, rooms } of this.panes) { r.visible = rooms.includes(this.viewer.room as RoomId); (r.material as THREE.ShaderMaterial).uniforms.uShut.value = shut; } }
  viewer: { cam: THREE.Camera | null; frame: number; room: string | null; show: (seen: boolean) => void } = { cam: null, frame: 0, room: null, show: () => {} };
  computer(x: number, y: number, z: number) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.34), this.screenMat); m.position.set(x, y, z); m.rotation.x = -0.05; this.H.group.add(m); this.screenAt.set(x, y, z); this.list.push({ objs: [m], label: () => `turn the computer ${this.screen ? 'off' : 'on'}`, use: () => { this.screen = !this.screen; this.screenT = 0; this.screenMat.color.set(this.screen ? 0xffffff : 0x050608); this.onNoise('key', m.position); } }); }
  /** The computer is running this game. */
  paintScreen(from: HTMLCanvasElement, dt: number, near: boolean) { if (!this.canvas || !this.screen || !near || (this.screenT -= dt) > 0) return; this.screenT = 0.12; const c = this.canvas.getContext('2d')!, a = from.width / from.height, w = this.canvas.width, h = this.canvas.height, H = Math.min(h, w / a); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.drawImage(from, (w - H * a) / 2, (h - H) / 2, H * a, H); this.screenTex.needsUpdate = true; }
  globe(m: THREE.Material, x: number, y: number, z: number) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.16, 48, 32), m); o.position.set(x, y, z); o.rotation.set(0.1, 1.2, 0); this.H.group.add(o); this.ball = o; this.list.push({ objs: [o], label: () => 'spin the Moon', use: () => { this.spin = 7; this.onNoise('spin', o.position); } }); }
  duck(o: THREE.Object3D) { this.ducky = o; this.list.push({ objs: [o], label: () => 'squeeze the duck', use: () => { this.squash = 1; this.onNoise('squeak', o.position); } }); }

  private pour(id: string, x: number, y0: number, y1: number, z: number, r: number, m: THREE.Material) { const o = new THREE.Mesh(cyl(r, r * 0.72, y0 - y1, 14), m); o.position.set(x, (y0 + y1) / 2, z); o.visible = false; this.H.group.add(o); this.water.push({ o, id }); return new THREE.Vector3(x, y1, z); }
  private tap(o: THREE.Object3D, axis: Mover['axis'], to: number, id: string, at: THREE.Vector3) { const m = this.mover(o, axis, true, to * D); this.list.push({ objs: [o], label: () => `turn the tap ${m.open ? 'off' : 'on'}`, use: () => { m.open = !m.open; this.onNoise('tap', at); if (m.open) this.running.set(id, at); else this.running.delete(id); } }); }
  /** The kitchen and bathroom, with every door and drawer on its own hinge. */
  fittings() {
    const put = (file: string, room: RoomId) => model(file).then((g) => { g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const src = m.material as THREE.MeshStandardMaterial; if (['stone_counter', 'oak', 'linen', 'navy_paint'].includes(src.name)) m.geometry = metricUV(m.geometry, src.name === 'oak' ? 0.8 : src.name === 'linen' ? 0.25 : 0.9, src.name === 'oak'); m.material = this.H.adopt(room, src); }); this.H.furnishings(room).add(g); return (n: string) => g.getObjectByName(n)!; });
    const wet = new THREE.MeshStandardMaterial({ color: 0xbfd4da, transparent: true, opacity: 0.42, roughness: 0.05, depthWrite: false });
    jobs.push(put('kitchen.glb', 'kitchen').then((n) => {
      const door = (id: string, to: number, name = 'cupboard', noise: [Noise, Noise] = ['cupboard', 'cupboard-shut'], ax: Mover['axis'] = 'y') => { const o = n(id), m = this.mover(o, ax, true, to * D, 6); this.toggle([o], m, name, noise); return m; };
      for (let i = 1; i <= 3; i++) { door(`door_east_${i}`, -89); door(`door_upper_${i}`, -89); } for (let i = 1; i <= 6; i++) { door(`door_south_${i}`, 89); const o = n(`drawer_south_${i}`); this.toggle([o], this.mover(o, 'z', false, -0.36), 'drawer', ['drawer', 'drawer-shut']); }
      for (const [id, to] of [['drawer_east_1', -0.176], ['drawer_east_2', -0.36]] as [string, number][]) this.toggle([n(id)], this.mover(n(id), 'x', false, to), 'drawer', ['drawer', 'drawer-shut']);
      this.fridgeM = door('door_fridge', -88, 'fridge', ['fridge', 'fridge-shut']); door('door_freezer', -88, 'freezer', ['fridge', 'fridge-shut']); door('door_oven', 89, 'oven', ['cupboard', 'cupboard-shut'], 'z');
      fridgeNotes(this.H, n('door_fridge'));
      const burners = [[-0.14, -0.18], [0.14, -0.18], [-0.14, 0.18], [0.14, 0.18]], fire = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'varying vec2 u; uniform float t; void main(){ float k=fract(u.x*28.0)-0.5, h=u.y/(0.72+0.18*sin(t*19.0+floor(u.x*28.0)*2.4)); float f=smoothstep(0.5,0.12,abs(k)/(1.0-0.75*clamp(h,0.0,1.0)))*(1.0-smoothstep(0.55,1.0,h)); gl_FragColor=vec4(mix(vec3(0.1,0.45,2.6),vec3(0.35,0.3,1.1),h)*f,f); }' });
      for (let i = 1; i <= 5; i++) { const o = n(`knob_stove_${i}`), m = this.mover(o, 'x', true, -130 * D), b = burners[i - 1]; if (b) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.046, 0.024, 56, 1, true), fire); f.position.set(5.93 + b[0], 1.29, -12.16 + b[1]); f.visible = false; this.H.group.add(f); const F = { o: f, on: false, t: 0 }; this.flames.push(F); this.list.push({ objs: [o], label: () => `turn the burner ${m.open ? 'off' : 'on'}`, use: () => { m.open = !m.open; F.on = m.open; this.onNoise('knob', o.position); } }); } else this.list.push({ objs: [o], label: () => `turn the oven ${m.open ? 'off' : 'on'}`, use: () => { m.open = !m.open; this.onNoise('knob', o.position); } }); }
      this.tap(n('tap_kitchen_lever'), 'x', -40, 'sink', this.pour('sink', 2.9, 1.52, 1.09, -10.41, 0.008, wet));
      const tl = n('toaster_lever'), tm = this.toastM = this.mover(tl, 'y', false, -0.084, 12); this.list.push({ objs: [tl], label: () => 'push the toaster down', use: () => { if (tm.open) return; tm.open = true; this.toastT = 9; this.onNoise('toast', tl.position); } });
    }), put('bath.glb', 'bath').then((n) => {
      for (let i = 1; i <= 3; i++) { const o = n(`drawer_vanity_${i}`); this.toggle([o], this.mover(o, 'x', false, 0.338), 'drawer', ['drawer', 'drawer-shut']); }
      const lid = this.mover(n('toilet_lid'), 'z', true, -90 * D, 5), seat = this.mover(n('toilet_seat'), 'z', true, -90 * D, 5); this.toggle([lid.o], lid, 'toilet lid', ['lid', 'lid'], ['lift', 'lower']); this.list.push({ objs: [seat.o], label: () => `${seat.open ? 'lower' : 'lift'} the seat`, use: () => { if (!lid.open) lid.open = true; else seat.open = !seat.open; this.onNoise('lid', seat.o.position); } }); this.lid = () => lid.open;
      const fl = n('flush'), fm = this.mover(fl, 'y', false, -0.005, 14); this.list.push({ objs: [fl], label: () => 'flush the toilet', use: () => { fm.open = true; setTimeout(() => { fm.open = false; }, 260); this.onNoise('flush', fl.position); } });
      const tub = this.pour('tub', 0.47, 1.08, 0.66, -17.44, 0.012, wet); this.tap(n('tap_bath_1'), 'x', -90, 'tub', tub); this.tap(n('tap_bath_2'), 'x', 90, 'tub2', tub); this.tap(n('tap_vanity_lever'), 'z', 40, 'basin', this.pour('basin', -1.95, 1.33, 1.2, -15.6, 0.007, wet));
    }));
  }
  private fridgeM?: Mover; lid = () => false;

  update(dt: number, level: Record<LightId, number>) {
    for (const animate of this.animations) animate(dt);
    let busy = false; for (const m of this.movers) { const to = m.open ? 1 : 0; if (m.t === to && m.o.userData.set) continue; m.t += (to - m.t) * (1 - Math.exp(-dt * m.speed)); if (Math.abs(to - m.t) < 0.002) m.t = to; m.o.userData.set = m.t === to; busy = true; const v = (this.innerDoors.includes(m) ? 0 : m.from) + m.to * m.t; if (m.turn) m.o.rotation[m.axis] = v; else m.o.position[m.axis] = v; }
    if (busy) this.onMove(); this.innerDoors.forEach((m, i) => { this.inner[i] = m.t; }); this.fridge = this.fridgeM?.t ?? 0;
    const C = this.H.cover; for (const id of Object.keys(C) as (keyof typeof C)[]) { const to = this.shut[id] ? 1 : 0; C[id] += Math.sign(to - C[id]) * Math.min(Math.abs(to - C[id]), dt * 1.1); }
    for (const c of this.cloths) { const t = C[c.id], e = t * t * (3 - 2 * t); for (const s of c.sides) s.scale.x = Math.sign(s.scale.x) * (1 + (c.half / c.w - 1) * e); }
    if (this.shade) { const e = 0.07 + 0.93 * C.kitchen, S = this.shade; S.cloth.scale.y = S.h * e; S.bar.position.y = S.y - S.h * e; }
    if (this.ball && this.spin > 0.001) { this.ball.rotation.y += this.spin * dt; this.spin *= Math.exp(-dt * 0.55); }
    if (this.ducky) { this.squash *= Math.exp(-dt * 9); const s = this.ducky.scale.x || 1; this.ducky.scale.y = s * (1 - 0.35 * this.squash); }
    const bed = level.bed ?? 0; this.charge = bed > 0.3 ? Math.min(1, this.charge + dt * 0.2) : Math.max(0.22, this.charge * Math.exp(-dt / 240)); this.glowPaint.color.setRGB(0.42 * bed + 0.03 * this.charge, 0.44 * bed + 0.085 * this.charge, 0.32 * bed + 0.045 * this.charge);
    const on = (id: string) => this.running.has(id) || (id === 'tub' && this.running.has('tub2')); for (const w of this.water) w.o.visible = on(w.id);
    for (const f of this.flames) { f.t += dt; f.o.visible = f.on; (f.o.material as THREE.ShaderMaterial).uniforms.t.value = f.t; }
    if (this.toastT > 0 && (this.toastT -= dt) <= 0 && this.toastM) { this.toastM.open = false; this.onNoise('pop', this.toastM.o.position); }
  }
  /** Sets the bedside clock to the time of night. */
  kitchenClock?: (hour: number) => void;
  setClock(h: number) { this.kitchenClock?.(h); const c = this.clock; if (!c) return; const f = (n: string) => c.getObjectByName(n), a = f('houd_hand'), b = f('minute_hand'), s = f('second_hand'); if (a) a.rotation.z = -(h % 12) / 12 * Math.PI * 2; if (b) b.rotation.z = -(h % 1) * Math.PI * 2; if (s) s.rotation.z = -((h * 60) % 1) * Math.PI * 2; }
}
