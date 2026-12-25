import * as THREE from 'three';
import { Kit, box, canvasTex, cyl, metricUV, rbox, tube, turned } from '../core/kit';
import { rng } from '../core/noise';
import { recipes, type Surface } from '../core/surfaces';
import type { Box2 } from './yard';

export type RoomId = 'living' | 'kitchen' | 'bed' | 'bath' | 'den';
export type LightId = RoomId | 'porch' | 'strings';
export const LIGHTS: Record<LightId, { name: string; stray: number }> = {
  porch: { name: 'porch lights', stray: 0.3 }, strings: { name: 'string lights', stray: 0.27 }, living: { name: 'living room lamps', stray: 0.2 }, kitchen: { name: 'kitchen lights', stray: 0.14 },
  den: { name: 'den light', stray: 0.05 }, bed: { name: 'bedroom lamps', stray: 0.05 }, bath: { name: 'bathroom light', stray: 0.04 },
};
export interface Switch { light: LightId; pos: THREE.Vector3; normal: THREE.Vector3; group: THREE.Group; rocker: THREE.Object3D }

/** Outside faces and floor of the house. The front wall is the one with the deck. */
export interface Seg { x0: number; z0: number; x1: number; z1: number }
export const HOUSE = { x0: -8, x1: 6.4, z0: -18, z1: -10, floor: 0.36, ceil: 3.08 };
const F = HOUSE.floor, C = HOUSE.ceil, T = 0.16, IX0 = HOUSE.x0 + T, IX1 = HOUSE.x1 - T, IZ0 = HOUSE.z0 + T, IZ1 = HOUSE.z1 - T, P0 = -14.06, P1 = -13.94, HEAD = 2.42;
const DOOR = { x0: -1.85, x1: -0.15, y1: 2.5 };
type Hole = [number, number, number, number];
const SOUTH: Hole[] = [[-6.25, -4.35, 1.125, 2.375], [DOOR.x0, DOOR.x1, F, DOOR.y1], [2.15, 3.65, 1.42, 2.4]];
const NORTH: Hole[] = [[-5.2, -3.4, 1.2, 2.4], [-1.2, -0.2, 1.8, 2.4], [2.6, 4.4, 1.3, 2.4]];
const INNER: Hole[] = [[-3.65, -2.75, F, HEAD], [-1.15, -0.25, F, HEAD], [1.55, 2.45, F, HEAD]];

interface Room { lamps: [number, number, number][]; color: [number, number, number]; power: number; kind: number[]; near: RoomId[]; boxes: number[][] }
// Partitions double as shadow casters, so lamplight only reaches the next room through its doorway.
const PART = [[-8, F, P0, -3.65, C, P1], [-2.75, F, P0, -1.15, C, P1], [-0.25, F, P0, 1.55, C, P1], [2.45, F, P0, 6.4, C, P1], [-8, HEAD, P0, 6.4, C, P1]];
const ROOMS: Record<RoomId, Room> = {
  living: { lamps: [[-7.25, 1.98, -13.35], [0.15, 1.5, -13.66]], color: [1, 0.66, 0.36], power: 5.6, kind: [1, 1], near: ['kitchen'], boxes: [[1.14, F, P1, 1.26, C, -12.7], [-6.65, F, -13.9, -4.55, 0.78, -13.0], [-6.65, 0.7, -13.92, -4.55, 1.16, -13.7], [-6.2, 0.62, -12.5, -5.0, 0.76, -11.9], [-0.05, 1.0, -13.9, 0.95, 1.16, -13.5]] },
  kitchen: { lamps: [[3.25, 2.24, -12.5], [4.15, 2.24, -12.5]], color: [1, 0.8, 0.58], power: 5.4, kind: [2, 2], near: ['living'], boxes: [[1.14, F, P1, 1.26, C, -12.7], [3.0, F, -12.84, 4.4, 1.25, -12.16], [1.78, F, -10.76, 6.2, 1.25, -10.16], [5.64, F, -12.9, 6.2, 1.25, -10.8], [5.52, F, -13.9, 6.2, 2.1, -13.02]] },
  bed: { lamps: [[-7.5, 1.4, -14.9], [-7.5, 1.4, -17.1]], color: [1, 0.6, 0.32], power: 3.8, kind: [1, 1], near: ['living'], boxes: [...PART, [-7.7, F, -16.8, -5.66, 0.92, -15.2], [-2.75, F, -17.2, -2.3, 1.2, -15.8]] },
  bath: { lamps: [[-1.95, 2.28, -15.85], [-1.95, 2.28, -15.35]], color: [1, 0.9, 0.78], power: 2.5, kind: [0, 0], near: ['living'], boxes: [...PART, [-2.12, F, -16.1, -1.62, 1.15, -15.1], [-2.1, F, -17.8, 0.7, 0.9, -17.06], [0.15, F, -16.1, 0.7, 0.8, -15.7]] },
  den: { lamps: [[3.4, 2.84, -15.9], [2.86, 1.5, -17.42]], color: [1, 0.74, 0.48], power: 3.4, kind: [0, 2], near: ['kitchen'], boxes: [...PART, [2.7, 0.98, -17.8, 4.3, 1.1, -17.12], [5.0, F, -15.3, 5.8, 0.8, -14.5]] },
};
const NBOX = 9;

const HEADER = `varying vec3 vRoomP; uniform vec3 uLP[4]; uniform vec3 uLC[4]; uniform float uLK[4]; uniform vec3 uB0[${NBOX}]; uniform vec3 uB1[${NBOX}]; uniform vec3 uNight;
float lampVis(vec3 p, vec3 l){ vec3 d=l-p; float L=length(d), s=1.0; vec3 m=1.0/(d+vec3(1e-5)); for(int i=0;i<${NBOX};i++){ vec3 a=(uB0[i]-p)*m, b=(uB1[i]-p)*m, lo=min(a,b), hi=max(a,b); float n=max(max(lo.x,lo.y),max(lo.z,0.0)), f=min(min(hi.x,hi.y),min(hi.z,1.0)); s*=1.0-smoothstep(0.004,0.11,(f-n)*L); } return s; }
`;
const LAMPS = `{ vec3 wn=inverseTransformDirection(normal,viewMatrix), wv=normalize(cameraPosition-vRoomP), base=diffuseColor.rgb*(1.0-metalnessFactor), sc=mix(vec3(0.04),diffuseColor.rgb,metalnessFactor), lit=vec3(0.0), sp=vec3(0.0), bounce=uNight*(0.75+0.25*wn.y);
 float ra=max(roughnessFactor*roughnessFactor,0.02), r2=ra*ra;
 for(int i=0;i<4;i++){ if(uLC[i].r<0.002) continue; vec3 l=uLP[i]-vRoomP; float d2=dot(l,l); l/=sqrt(d2); float nl=dot(wn,l), vis=1.0; float up=-l.y, K=uLK[i], thru=1.0;
  // a shade glows softly through its sides and throws hard pools up and down; a pendant only throws light down
  if(K>1.5) thru=mix(0.05,1.0,smoothstep(-0.02,0.10,l.y)); else if(K>0.5) thru=l.y>0.0?mix(0.30,1.15,smoothstep(0.44,0.60,l.y)):mix(0.30,1.5,smoothstep(0.62,0.76,up));
  // light that has bounced around the room: strongest near the lamp, weaker in far corners
  bounce+=uLC[i]*(i<2?1.0:0.25)*0.085*(0.22+1.0/(1.0+d2*0.16))*(0.85-0.25*wn.y);
  if(nl>0.0){ vis=lampVis(vRoomP+wn*0.012,uLP[i]); vec3 e=uLC[i]*nl*vis*thru/(0.55+d2); lit+=e; vec3 h=normalize(l+wv); float nh=max(dot(wn,h),0.0), q=nh*nh*(r2-1.0)+1.0, fr=pow(1.0-max(dot(h,wv),0.0),5.0); sp+=e*(sc+(1.0-sc)*fr)*min(r2/(q*q)*0.3,14.0); } }
 reflectedLight.directDiffuse+=base*(lit+bounce); reflectedLight.directSpecular+=sp+bounce*sc*(1.2-ra); }`;

export class House {
  group = new THREE.Group(); colliders: Box2[] = []; switches: Switch[] = []; doorOpen = false; doorObjs: THREE.Object3D[] = []; doorPos = new THREE.Vector3((DOOR.x0 + DOOR.x1) / 2, 1.4, -10.08);
  private leaves: THREE.Group[] = []; private swing = 0; private doorBox: Box2 = { x0: DOOR.x0, x1: DOOR.x1, z0: -10.16, z1: -10 };
  private uni = {} as Record<RoomId, Record<string, THREE.IUniform>>; private glow = {} as Record<RoomId, THREE.MeshBasicMaterial>; private surf!: Record<string, Surface>; private cache = new Map<string, THREE.MeshStandardMaterial>();
  private led = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.4, 0.5) }); private standby = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.06, 0.03) });

  inside(x: number, z: number) { return x > HOUSE.x0 + 0.05 && x < HOUSE.x1 - 0.05 && z > HOUSE.z0 && z < HOUSE.z1 - 0.08; }
  roomAt(x: number, z: number): RoomId | null { return !this.inside(x, z) ? null : z > -14 ? (x < 1.2 ? 'living' : 'kitchen') : x < -2.2 ? 'bed' : x < 0.8 ? 'bath' : 'den'; }

  constructor() {
    for (const id of Object.keys(ROOMS) as RoomId[]) {
      const R = ROOMS[id], ps = [...R.lamps, ...R.near.flatMap((n) => ROOMS[n].lamps)].slice(0, 4), v = (n: number, f: (i: number) => number[]) => Array.from({ length: n }, (_, i) => new THREE.Vector3(...f(i)));
      this.uni[id] = { uLP: { value: v(4, (i) => ps[i] ?? [0, 0, 0]) }, uLC: { value: v(4, () => [0, 0, 0]) }, uB0: { value: v(NBOX, (i) => R.boxes[i]?.slice(0, 3) ?? [0, -99, 0]) }, uB1: { value: v(NBOX, (i) => R.boxes[i]?.slice(3) ?? [0, -99, 0]) }, uLK: { value: [0, 1, 2, 3].map((i) => [...R.kind, ...R.near.flatMap((n) => ROOMS[n].kind)][i] ?? 0) }, uNight: { value: new THREE.Color(0.016, 0.022, 0.036) } };
      this.glow[id] = new THREE.MeshBasicMaterial();
    }
  }
  /** A material that is lit by its own room's lamps, by whatever comes through the doorway, and by your headlamp. */
  private lit(room: RoomId, key: string, o: THREE.MeshStandardMaterialParameters) {
    const id = room + key; let m = this.cache.get(id); if (m) return m; m = new THREE.MeshStandardMaterial(o); this.cache.set(id, m);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni[room]); s.vertexShader = 'varying vec3 vRoomP;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvRoomP=(modelMatrix*vec4(transformed,1.0)).xyz;');
      const begin = THREE.ShaderChunk.lights_fragment_begin.replace(/NUM_POINT_LIGHTS > 0/g, '0 > 1').replace(/NUM_DIR_LIGHTS > 0/g, '0 > 1').replace(/NUM_HEMI_LIGHTS > 0/g, '0 > 1');
      s.fragmentShader = HEADER + s.fragmentShader.replace('#include <lights_fragment_begin>', begin).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LAMPS);
    };
    m.customProgramCacheKey = () => 'room'; return m;
  }
  private m(room: RoomId, name: keyof typeof this.PAL) { const [s, color, roughness, metalness] = this.PAL[name]; return this.lit(room, name, { ...(s ? this.surf[s] : {}), color, roughness, metalness }); }
  private PAL = {
    paint: ['powder', 0xc9bca6, 0.9, 0], sage: ['powder', 0x86937b, 0.9, 0], blue: ['powder', 0x6f8794, 0.9, 0], navy: ['powder', 0x3d4f63, 0.9, 0], white: [null, 0xe6e2d8, 0.45, 0], ceil: ['powder', 0xd6cfc0, 0.95, 0],
    floor: ['floor', 0xffffff, 0.8, 0], tile: ['tile', 0xffffff, 1, 0], check: ['check', 0xffffff, 1, 0], oak: ['oak', 0xffffff, 0.8, 0], walnut: ['oak', 0x8a6a52, 0.75, 0], counter: ['conc', 0xd8d4cc, 0.35, 0],
    sofa: ['weave', 0x3f5a63, 1, 0], cushion: ['weave', 0xb0752f, 1, 0], linen: ['weave', 0xe9e2d3, 1, 0], quilt: ['weave', 0x47607e, 1, 0], curtain: ['weave', 0xb9a98c, 1, 0], armchair: ['weave', 0x8b4a34, 1, 0],
    bkBlue: ['weave', 0x2b3f52, 0.85, 0], bkRust: ['weave', 0x6e2f21, 0.85, 0], bkOchre: ['weave', 0x8a6a35, 0.85, 0], bkGreen: ['weave', 0x34452f, 0.85, 0], bkPlum: ['weave', 0x43293a, 0.85, 0],
    black: [null, 0x121316, 0.4, 0], steel: ['brushed', 0xb9bcc0, 0.35, 0.85], brass: [null, 0xb98d45, 0.3, 0.9], china: [null, 0xf0eee9, 0.12, 0], leaf: [null, 0x2f5129, 0.42, 0], terra: ['conc', 0xb0623f, 0.9, 0], screen: [null, 0x07080a, 0.12, 0], mirror: [null, 0xaab4ba, 0.08, 0.6],
  } as const satisfies Record<string, readonly [string | null, number, number, number]>;

  build(side: THREE.Material, trim: THREE.Material, base: string) {
    this.surf = { powder: recipes.powder(), floor: recipes.planks(6, [0.36, 0.24, 0.15], [0.5, 0.35, 0.22], 0.012), oak: recipes.planks(2, [0.46, 0.33, 0.21], [0.56, 0.42, 0.28], 0.004), weave: recipes.weave(), conc: recipes.concrete(), brushed: recipes.brushed(), tile: recipes.tiles(8, [0.78, 0.8, 0.78], [0.86, 0.87, 0.84]), check: recipes.tiles(4, [0.36, 0.42, 0.44], [0.62, 0.66, 0.66]) };
    const out = new Kit(); this.shell(out, side, trim); this.group.add(out.build());
    const k = new Kit(); this.rooms(k); this.living(k, base); this.kitchen(k); this.bedroom(k); this.bath(k); this.den(k, base); const g = k.build(false); this.group.add(g);
    this.doors(); this.plates(); this.update(0, {} as Record<LightId, number>);
  }

  /** One wall face with openings. `n` is the way it faces; holes are given along the wall, in world metres. */
  private skin(k: Kit, m: THREE.Material, n: '+x' | '-x' | '+z' | '-z', at: number, a: number, b: number, y0: number, y1: number, holes: Hole[] = [], tile = 1, depth = 0) {
    const flip = n === '+x' || n === '-z' ? -1 : 1, S = (p: [number, number][]) => p.map(([u, y]) => new THREE.Vector2(u * flip, y)), s = new THREE.Shape(S([[a, y0], [b, y0], [b, y1], [a, y1]]));
    for (const [h0, h1, v0, v1] of holes) if (h0 >= a - 0.01 && h1 <= b + 0.01) s.holes.push(new THREE.Path(S([[h0, v0 <= y0 ? y0 + 0.001 : v0], [h1, v0 <= y0 ? y0 + 0.001 : v0], [h1, v1], [h0, v1]])));
    const g = metricUV(depth ? new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(s), tile), r = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[n];
    k.add(m, g, n[1] === 'x' ? at : 0, 0, n[1] === 'z' ? at : 0, [0, r, 0]);
  }
  private shell(k: Kit, side: THREE.Material, trim: THREE.Material) {
    const { x0, x1, z0, z1 } = HOUSE, top = 3.45, d = T - 0.02; this.skin(k, side, '+z', z1 - d, x0, x1, 0.3, top, SOUTH, 1.1, d); this.skin(k, side, '-z', z0 + d, x0, x1, 0.3, top, NORTH, 1.1, d); this.skin(k, side, '+x', x1 - d, z0, z1, 0.3, top, [], 1.1, d); this.skin(k, side, '-x', x0 + d, z0, z1, 0.3, top, [], 1.1, d);
    const glass = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.04, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
    const win = ([a, b, y0, y1]: Hole, z: number, s: number) => { const w = b - a, h = y1 - y0, x = (a + b) / 2, y = (y0 + y1) / 2;
      for (const t of [-1, 1]) { k.add(trim, rbox(0.1, h + 0.2, T + 0.09), x + t * (w / 2 + 0.03), y, z - s * T / 2 + s * 0.02); k.add(trim, rbox(w + 0.26, 0.1, T + 0.1), x, y + t * (h / 2 + 0.03), z - s * T / 2 + s * 0.02); }
      k.add(trim, box(0.035, h, 0.045), x, y, z - s * 0.07); k.add(trim, box(w, 0.035, 0.045), x, y, z - s * 0.07); k.add(glass, new THREE.PlaneGeometry(w, h), x, y, z - s * 0.08); };
    win(SOUTH[0], z1, 1); win(SOUTH[2], z1, 1); for (const h of NORTH) win(h, z0, -1);
    for (const x of [DOOR.x0, DOOR.x1]) k.add(trim, rbox(0.1, DOOR.y1 - F + 0.08, T + 0.1), x + Math.sign(x + 1) * 0.045, (DOOR.y1 + F) / 2, z1 - T / 2 + 0.015); k.add(trim, rbox(DOOR.x1 - DOOR.x0 + 0.3, 0.12, T + 0.11), -1, DOOR.y1 + 0.055, z1 - T / 2 + 0.015); k.add(trim, rbox(DOOR.x1 - DOOR.x0, 0.03, T + 0.06), -1, F + 0.002, z1 - T / 2);
    const c = (a: number, b: number, z: number, y: number) => this.colliders.push({ x0: a, x1: b, z0: z, z1: y }); c(x0, DOOR.x0, IZ1, z1); c(DOOR.x1, x1, IZ1, z1); c(x0, x1, z0, IZ0); c(x0, IX0, z0, z1); c(IX1, x1, z0, z1);
    let u = x0; for (const [a, b] of INNER) { c(u, a, P0, P1); u = b; } c(u, x1, P0, P1); c(-2.26, -2.14, z0, P0); c(0.74, 0.86, z0, P0); c(1.14, 1.26, P1, -12.7); this.colliders.push(this.doorBox);
  }
  private rooms(k: Kit) {
    const { m } = this, w = (r: RoomId, p: Parameters<House['m']>[1], n: '+x' | '-x' | '+z' | '-z', at: number, a: number, b: number, h: Hole[] = [], y0 = F, tile = 0.4) => { this.skin(k, this.m(r, p), n, at, a, b, y0, C, h, tile); if (y0 === F) for (const [u0, u1] of gaps(a, b, h.filter((q) => q[2] <= F))) this.base(k, r, n, at, u0, u1); };
    const gaps = (a: number, b: number, h: Hole[]) => { const o: [number, number][] = []; let u = a; for (const q of h) { if (q[0] < a || q[1] > b) continue; if (q[0] - 0.07 > u) o.push([u, q[0] - 0.07]); u = q[1] + 0.07; } if (b > u) o.push([u, b]); return o; };
    w('living', 'paint', '-z', IZ1, IX0, 1.2, SOUTH); w('kitchen', 'sage', '-z', IZ1, 1.2, IX1, SOUTH); w('living', 'paint', '+x', IX0, P1, IZ1); w('kitchen', 'sage', '-x', IX1, P1, IZ1); w('living', 'paint', '+z', P1, IX0, 1.2, INNER); w('kitchen', 'sage', '+z', P1, 1.2, IX1, INNER);
    w('living', 'paint', '-x', 1.14, P1, -12.7); w('kitchen', 'sage', '+x', 1.26, P1, -12.7); k.add(this.m('living', 'white'), rbox(0.15, C - F, 0.05, 0.004), 1.2, (C + F) / 2, -12.69); k.add(this.m('living', 'white'), rbox(0.15, 0.34, 2.55, 0.006), 1.2, C - 0.16, -11.42);
    w('bed', 'blue', '-z', P0, IX0, -2.26, INNER); w('bed', 'blue', '+z', IZ0, IX0, -2.26, NORTH); w('bed', 'blue', '+x', IX0, IZ0, P0); w('bed', 'blue', '-x', -2.26, IZ0, P0);
    w('bath', 'tile', '-z', P0, -2.14, 0.74, INNER, F, 1.2); w('bath', 'tile', '+z', IZ0, -2.14, 0.74, NORTH, F, 1.2); w('bath', 'tile', '+x', -2.14, IZ0, P0, [], F, 1.2); w('bath', 'tile', '-x', 0.74, IZ0, P0, [], F, 1.2);
    w('den', 'navy', '-z', P0, 0.86, IX1, INNER); w('den', 'navy', '+z', IZ0, 0.86, IX1, NORTH); w('den', 'navy', '+x', 0.86, IZ0, P0); w('den', 'navy', '-x', IX1, IZ0, P0);
    const flat = (r: RoomId, p: Parameters<House['m']>[1], a: number, b: number, z0: number, z1: number, tile: number) => { k.add(this.m(r, p), metricUV(box(b - a, 0.02, z1 - z0), tile), (a + b) / 2, F - 0.01, (z0 + z1) / 2); k.add(this.m(r, 'ceil'), metricUV(new THREE.PlaneGeometry(b - a, z1 - z0).rotateX(Math.PI / 2), 1), (a + b) / 2, C, (z0 + z1) / 2); };
    flat('living', 'floor', IX0, 1.2, -14, IZ1 + 0.1, 1.1); flat('kitchen', 'floor', 1.2, IX1, -14, IZ1, 1.1); flat('bed', 'floor', IX0, -2.2, IZ0, -14, 1.1); flat('bath', 'check', -2.2, 0.8, IZ0, -14, 0.9); flat('den', 'floor', 0.8, IX1, IZ0, -14, 1.1); void m;
    // window and door linings on the room side, so the porch light does not tint them
    const lining = (r: RoomId, [a, b, y0, y1]: Hole, z: number, s: number) => { const W = this.m(r, 'white'), w = b - a, h = y1 - y0, x = (a + b) / 2, y = (y0 + y1) / 2, door = y0 <= F; for (const t of [-1, 1]) { k.add(W, rbox(0.1, h + 0.2, 0.05, 0.005), x + t * (w / 2 + 0.032), y + (door ? 0.02 : 0), z + s * 0.022); k.add(W, box(0.012, h, 0.13), x + t * (w / 2 - 0.022), y, z - s * 0.045); if (t < 0 && door) continue; k.add(W, rbox(w + (t < 0 ? 0.36 : 0.31), t < 0 ? 0.1 : 0.14, t < 0 ? 0.1 : 0.054, 0.005), x, y + t * (h / 2 + (t < 0 ? 0.032 : 0.05)), z + s * (t < 0 ? 0.045 : 0.024)); k.add(W, box(w, 0.012, 0.13), x, y + t * (h / 2 - 0.022), z - s * 0.045); } if (!door) { k.add(W, box(0.036, h, 0.014), x, y, z - s * 0.06); k.add(W, box(w, 0.036, 0.014), x, y, z - s * 0.06); } };
    lining('living', SOUTH[0], IZ1, -1); lining('living', SOUTH[1], IZ1, -1); lining('kitchen', SOUTH[2], IZ1, -1); lining('bed', NORTH[0], IZ0, 1); lining('bath', NORTH[1], IZ0, 1); lining('den', NORTH[2], IZ0, 1);
    // casings and open doors for the three back rooms, hinged on their left side
    INNER.forEach(([a, b], i) => { const r = (['bed', 'bath', 'den'] as RoomId[])[i], f: RoomId = i === 2 ? 'kitchen' : 'living';
      for (const [rm, z] of [[f, P1 + 0.012], [r, P0 - 0.012]] as [RoomId, number][]) { for (const x of [a - 0.035, b + 0.035]) k.add(this.m(rm, 'white'), rbox(0.08, HEAD - F + 0.07, 0.03, 0.004), x, (HEAD + F) / 2 + 0.03, z); k.add(this.m(rm, 'white'), rbox(b - a + 0.15, 0.08, 0.03, 0.004), (a + b) / 2, HEAD + 0.035, z); }
      for (const [x, w] of [[a + 0.006, 0.012], [b - 0.006, 0.012]]) k.add(this.m(f, 'white'), box(w, HEAD - F, 0.12), x, (HEAD + F) / 2, -14); k.add(this.m(f, 'white'), box(b - a, 0.012, 0.12), (a + b) / 2, HEAD - 0.006, -14);
      k.at(b - 0.02, F, P0 - 0.01, [0, -1.72, 0], () => this.panelDoor(k, r, 0.86, HEAD - F - 0.02, -1)); });
    // a front door you will not need tonight
    k.at(IX0 + 0.03, F, -12.55, [0, Math.PI / 2, 0], () => { this.panelDoor(k, 'living', 0.92, 2.06, 1, 'walnut'); for (const x of [-0.05, 0.97]) k.add(this.m('living', 'white'), rbox(0.09, 2.14, 0.05), x, 1.07, 0); k.add(this.m('living', 'white'), rbox(1.12, 0.09, 0.05), 0.46, 2.13, 0); });
  }
  private base(k: Kit, r: RoomId, n: string, at: number, a: number, b: number) { const L = b - a, x = n[1] === 'x', s = n[0] === '+' ? 1 : -1; k.add(this.m(r, 'white'), x ? box(0.016, 0.11, L) : box(L, 0.11, 0.016), x ? at + s * 0.008 : (a + b) / 2, F + 0.055, x ? (a + b) / 2 : at + s * 0.008); }
  private panelDoor(k: Kit, r: RoomId, w: number, h: number, dir: number, mat: 'white' | 'walnut' = 'white') { const m = this.m(r, mat); k.add(m, rbox(w, h, 0.036, 0.003), dir * w / 2, h / 2 + 0.005, 0); for (const [y, q] of [[0.52, 0.72], [1.46, 0.92]]) for (const u of [0.28, 0.72]) for (const z of [-0.018, 0.018]) k.add(m, rbox(w * 0.32, q, 0.012, 0.005), dir * w * u, y, z); for (const z of [-1, 1]) { k.add(this.m(r, 'brass'), cyl(0.026, 0.026, 0.012, 20), dir * (w - 0.07), 0.98, z * 0.024, [Math.PI / 2, 0, 0]); k.add(this.m(r, 'brass'), new THREE.SphereGeometry(0.027, 18, 12), dir * (w - 0.07), 0.98, z * 0.062); } }

  private solid(x: number, z: number, w: number, d: number) { this.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y1: F + 0.86 }); }
  private frame(k: Kit, r: RoomId, map: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) { k.at(x, y, z, [0, ry, 0], () => { k.add(this.m(r, 'black'), rbox(w + 0.09, h + 0.09, 0.025, 0.004), 0, 0, 0.013); k.add(this.m(r, 'white'), box(w + 0.05, h + 0.05, 0.002), 0, 0, 0.026); k.add(this.lit(r, 'art' + map.uuid, { map, roughness: 0.35 }), new THREE.PlaneGeometry(w, h), 0, 0, 0.0285); }); }
  private art(url: string, sx = 1, ox = 0) { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = sx; t.offset.x = ox; t.anisotropy = 8; return t; }
  private rug(k: Kit, r: RoomId, x: number, z: number, w: number, d: number, a: string, b: string, c: string) {
    const t = canvasTex(512, 384, (g) => { g.fillStyle = a; g.fillRect(0, 0, 512, 384); g.strokeStyle = b; g.lineWidth = 10; g.strokeRect(22, 22, 468, 340); g.lineWidth = 3; g.strokeRect(38, 38, 436, 308); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { const X = 72 + i * 46, Y = 77 + j * 46; g.fillStyle = (i + j) % 2 ? b : c; g.beginPath(); g.moveTo(X, Y - 17); g.lineTo(X + 17, Y); g.lineTo(X, Y + 17); g.lineTo(X - 17, Y); g.fill(); } const q = rng(4); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${q() < 0.5 ? '0,0,0' : '255,255,255'},.07)`; g.fillRect(q() * 512, q() * 384, 3, 1); } });
    k.add(this.lit(r, 'rug' + a, { map: t, roughness: 1 }), box(w, 0.014, d), x, F + 0.007, z);
  }
  private shade(k: Kit, r: RoomId, x: number, y: number, z: number, r0 = 0.13, r1 = 0.19, h = 0.24) { k.add(this.glow[r], cyl(r0, r1, h, 40, true), x, y, z); k.add(this.glow[r], cyl(r0 - 0.004, r1 - 0.004, h, 40, true).scale(-1, 1, 1), x, y, z); }
  private tableLamp(k: Kit, r: RoomId, x: number, y: number, z: number, m: 'china' | 'brass' | 'terra' = 'china') { k.add(this.m(r, m), turned([[0, 0], [0.07, 0], [0.075, 0.015], [0.05, 0.03], [0.085, 0.12], [0.07, 0.2], [0.022, 0.25], [0.014, 0.29], [0, 0.29]], 32), x, y, z); k.add(this.m(r, 'brass'), cyl(0.006, 0.006, 0.16, 10), x, y + 0.34, z); this.shade(k, r, x, y + 0.42, z, 0.1, 0.16, 0.2); }
  private books(k: Kit, r: RoomId, x0: number, x1: number, y: number, z: number, max: number, seed: number) { const q = rng(seed), cols = ['bkBlue', 'bkRust', 'bkOchre', 'bkGreen', 'linen', 'bkPlum', 'black'] as const; for (let x = x0; x < x1 - 0.03;) { if (q() < 0.08) { x += 0.08 + q() * 0.1; continue; } const w = 0.018 + q() * 0.03, h = max * (0.68 + q() * 0.3), d = 0.15 + q() * 0.05; k.add(this.m(r, cols[Math.floor(q() * 7)]), rbox(w, h, d, 0.002, 1), x + w / 2, y + h / 2, z + 0.01, [0, 0, q() < 0.06 ? 0.12 : 0]); if (q() < 0.6) for (const t of q() < 0.5 ? [0.82, 0.78] : [0.7]) k.add(this.m(r, 'brass'), box(w * 0.8, 0.0025, 0.001), x + w / 2, y + h * t, z + 0.01 + d / 2 + 0.0006); x += w + 0.0015; } }
  private shelf(k: Kit, r: RoomId, x: number, z: number, ry: number, w: number, h: number, n: number, seed: number, mat: 'oak' | 'walnut' = 'oak') {
    const M = this.m(r, mat), d = 0.3; k.at(x, F, z, [0, ry, 0], () => { for (const s of [-1, 1]) k.add(M, box(0.028, h, d, 0.8), s * (w / 2 - 0.014), h / 2, 0); k.add(M, box(w, h, 0.012, 0.8), 0, h / 2, -d / 2 + 0.006); for (let i = 0; i <= n; i++) { const y = 0.05 + i * (h - 0.065) / n; k.add(M, box(w - 0.05, 0.026, d - 0.01, 0.8, true), 0, y, 0); if (i < n) this.books(k, r, -w / 2 + 0.05, w / 2 - 0.05, y + 0.014, 0.02, (h - 0.065) / n - 0.06, seed + i); } });
    const q = Math.abs(Math.sin(ry)) > 0.5; this.solid(x, z, q ? d : w, q ? w : d);
  }
  private plant(k: Kit, r: RoomId, x: number, z: number, s: number) { const q = rng(8); k.add(this.m(r, 'terra'), turned([[0, 0], [0.13, 0], [0.18, 0.3], [0.2, 0.3], [0.2, 0.36], [0.17, 0.36], [0.16, 0.3], [0, 0.3]], 32), x, F, z, [0, 0, 0], s); for (let i = 0; i < 16; i++) { const a = q() * 6.28, l = (0.6 + q() * 0.75) * s, b = 0.25 + q() * 0.45, g = new THREE.PlaneGeometry(0.16 * s, l, 2, 7).translate(0, l / 2, 0), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const t = p.getY(j) / l; p.setXYZ(j, p.getX(j) * Math.sin(Math.PI * Math.min(1, t * 1.02 + 0.03)) ** 0.7, l * (t - b * t * t * 0.55), t * t * l * b + Math.abs(p.getX(j)) * 0.4); } g.computeVertexNormals(); const back = g.clone().index ? g.toNonIndexed() : g.clone(), bp = back.attributes.position, bn = back.attributes.normal; for (let j = 0; j < bp.count; j += 3) { const X = bp.getX(j), Y = bp.getY(j), Z = bp.getZ(j); bp.setXYZ(j, bp.getX(j + 1), bp.getY(j + 1), bp.getZ(j + 1)); bp.setXYZ(j + 1, X, Y, Z); } for (let j = 0; j < bn.count; j++) bn.setXYZ(j, -bn.getX(j), -bn.getY(j), -bn.getZ(j)); for (const h of [g, back]) k.add(this.m(r, 'leaf'), h, x, F + 0.28 * s, z, [0, a, 0]); } this.solid(x, z, 0.36 * s, 0.36 * s); }
  private curtains(k: Kit, r: RoomId, [a, b, , y1]: Hole, z: number, s: number) { k.add(this.m(r, 'brass'), cyl(0.011, 0.011, b - a + 0.7, 12), (a + b) / 2, y1 + 0.14, z + s * 0.14, [0, 0, Math.PI / 2]); for (const [x0, w] of [[a - 0.3, 0.34], [b - 0.04, 0.34]]) { const h = y1 + 0.13 - F - 0.05; for (const f of [1, -1]) { const g = new THREE.PlaneGeometry(w, h, 40, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, f * 0.03 * Math.sin(p.getX(i) * 88) * (1 - 0.25 * (p.getY(i) / h + 0.5))); g.computeVertexNormals(); k.add(this.m(r, 'curtain'), metricUV(g, 0.3), x0 + w / 2, F + 0.05 + h / 2, z + s * 0.14, [0, f > 0 ? 0 : Math.PI, 0]); } } }

  private living(k: Kit, base: string) {
    const M = (n: Parameters<House['m']>[1]) => this.m('living', n); this.rug(k, 'living', -5.6, -12.1, 2.9, 1.9, '#7a3327', '#d9b98a', '#2c4250');
    const sofa = (x: number, z: number, ry: number, w: number, c: 'sofa' | 'armchair') => { k.at(x, F, z, [0, ry, 0], () => { const n = w > 1.2 ? 3 : 1, iw = w - 0.36; k.add(M(c), metricUV(rbox(w, 0.24, 0.86, 0.04, 3), 0.25), 0, 0.22, 0); k.add(M(c), metricUV(rbox(w - 0.1, 0.52, 0.22, 0.07, 4), 0.25), 0, 0.56, -0.33, [-0.12, 0, 0]); for (const s of [-1, 1]) k.add(M(c), metricUV(rbox(0.2, 0.34, 0.84, 0.07, 4), 0.25), s * (w / 2 - 0.1), 0.44, 0.01); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * iw / n; k.add(M(c), metricUV(rbox(iw / n - 0.012, 0.15, 0.64, 0.05, 4), 0.25), u, 0.4, 0.1); k.add(M(c), metricUV(rbox(iw / n - 0.02, 0.38, 0.16, 0.06, 4), 0.25), u, 0.64, -0.18, [-0.2, 0, 0]); } for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(M('walnut'), cyl(0.022, 0.015, 0.1, 12), s * (w / 2 - 0.1), 0.05, t * 0.36); }); };
    sofa(-5.6, -13.44, 0, 2.1, 'sofa'); this.solid(-5.6, -13.42, 2.1, 0.9); k.add(M('cushion'), metricUV(rbox(0.4, 0.4, 0.13, 0.06, 4), 0.2), -6.25, F + 0.66, -13.36, [-0.35, 0.25, 0.12]); k.add(M('linen'), metricUV(rbox(0.38, 0.38, 0.12, 0.055, 4), 0.2), -4.95, F + 0.65, -13.36, [-0.35, -0.2, -0.1]);
    sofa(-7.0, -11.05, 1.0, 0.92, 'armchair'); this.solid(-7.0, -11.05, 0.85, 0.85);
    k.add(M('walnut'), metricUV(rbox(1.2, 0.035, 0.6, 0.01), 0.7, true), -5.6, F + 0.39, -12.2); k.add(M('walnut'), metricUV(rbox(1.05, 0.02, 0.48, 0.005), 0.7, true), -5.6, F + 0.16, -12.2); for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(M('walnut'), cyl(0.022, 0.016, 0.38, 12), -5.6 + s * 0.54, F + 0.19, -12.2 + t * 0.24); this.solid(-5.6, -12.2, 1.2, 0.6);
    const cover = canvasTex(256, 340, (c) => { c.fillStyle = '#101c30'; c.fillRect(0, 0, 256, 340); const q = rng(3); for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(255,255,255,${q()})`; c.fillRect(q() * 256, 80 + q() * 260, 2, 2); } c.fillStyle = '#e8b65a'; c.font = '700 38px "B612"'; c.fillText('NIGHT', 20, 52); c.fillText('OWL', 20, 92); c.beginPath(); c.arc(168, 220, 48, 0, 7); c.fill(); c.fillStyle = '#101c30'; c.beginPath(); c.arc(190, 208, 44, 0, 7); c.fill(); });
    k.add(this.lit('living', 'mag', { map: cover, roughness: 0.4 }), box(0.21, 0.006, 0.28).rotateY(0), -5.75, F + 0.412, -12.15, [0, 0.35, 0]); k.add(M('china'), turned([[0, 0], [0.036, 0], [0.041, 0.09], [0.037, 0.09], [0.033, 0.012], [0, 0.012]], 32), -5.28, F + 0.408, -12.1); k.add(M('china'), new THREE.TorusGeometry(0.026, 0.006, 8, 20), -5.235, F + 0.455, -12.1);
    // floor lamp and console lamp
    k.add(M('brass'), cyl(0.14, 0.15, 0.025, 32), -7.25, F + 0.012, -13.35); k.add(M('brass'), cyl(0.011, 0.011, 1.5, 12), -7.25, F + 0.76, -13.35); this.shade(k, 'living', -7.25, 1.98, -13.35, 0.16, 0.24, 0.3); this.solid(-7.25, -13.35, 0.3, 0.3);
    k.add(M('oak'), metricUV(rbox(1.1, 0.035, 0.34, 0.006), 0.7, true), 0.45, F + 0.8, -13.75); for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(M('black'), box(0.022, 0.79, 0.022), 0.45 + s * 0.5, F + 0.395, -13.75 + t * 0.13); k.add(M('oak'), metricUV(box(1.02, 0.02, 0.28), 0.7, true), 0.45, F + 0.2, -13.75); this.solid(0.45, -13.75, 1.1, 0.36); this.tableLamp(k, 'living', 0.15, F + 0.818, -13.72, 'terra'); this.books(k, 'living', 0.5, 0.85, F + 0.21, -13.75, 0.26, 77); k.add(M('china'), turned([[0, 0], [0.05, 0], [0.12, 0.045], [0.115, 0.05], [0.045, 0.01], [0, 0.01]], 32), 0.68, F + 0.818, -13.72);
    this.shelf(k, 'living', -1.96, -13.77, 0, 1.05, 2.0, 5, 60, 'walnut'); this.plant(k, 'living', -3.55, -10.62, 1.05); this.curtains(k, 'living', SOUTH[0], IZ1, -1);
    this.frame(k, 'living', this.art(base + 'milkyway.webp', 0.62, 0.19), 1.75, 0.56, -5.6, 2.12, P1 + 0.004, 0); const moon = this.art(base + 'moon-color.webp', 0.5, 0.25); this.frame(k, 'living', moon, 0.62, 0.62, 0.45, 2.2, P1 + 0.004, 0);
    // coat hooks by the front door, and a doormat at the back one
    k.add(M('oak'), metricUV(rbox(0.02, 0.09, 0.8, 0.004), 0.7), IX0 + 0.012, F + 1.65, -11.95 + 0.0, [0, 0, 0]); this.rug(k, 'living', -1, -10.72, 1.2, 0.6, '#4a463c', '#6d675a', '#3a372f');
  }
  private kitchen(k: Kit) {
    const M = (n: Parameters<House['m']>[1]) => this.m('kitchen', n), y = F + 0.87, front = (x: number, z: number, w: number, h: number, yy: number, ry: number, knob = 0) => k.at(x, yy, z, [0, ry, 0], () => { k.add(M('navy'), rbox(w - 0.008, h - 0.008, 0.02, 0.003), 0, 0, 0.01); k.add(M('navy'), rbox(w - 0.1, h - 0.1, 0.008, 0.003), 0, 0, 0.017); k.add(M('brass'), cyl(0.005, 0.005, 0.12, 10), knob * (w / 2 - 0.05), h > 0.3 ? (yy > 1.5 ? -h / 2 + 0.11 : h / 2 - 0.11) : 0, 0.045, knob ? [0, 0, 0] : [0, 0, Math.PI / 2]); });
    // south run with the sink, east run with the stove, then the fridge
    k.add(M('navy'), box(4.46, 0.77, 0.56), 4.01, F + 0.485, -10.45); k.add(M('black'), box(4.4, 0.1, 0.5), 4.01, F + 0.05, -10.42); k.add(M('counter'), metricUV(rbox(4.5, 0.04, 0.63, 0.006), 0.8), 4.0, y + 0.02, -10.475); for (let i = 0; i < 6; i++) { front(2.13 + i * 0.6, -10.73, 0.6, 0.18, F + 0.76, Math.PI); front(2.13 + i * 0.6, -10.73, 0.6, 0.58, F + 0.38, Math.PI, i % 2 ? 1 : -1); } this.solid(4.0, -10.47, 4.5, 0.64);
    k.add(M('navy'), box(0.56, 0.77, 1.0), 5.95, F + 0.485, -11.26); k.add(M('counter'), metricUV(rbox(0.63, 0.04, 0.99, 0.006), 0.8), 5.925, y + 0.02, -11.28); for (const z of [-11.03, -11.52]) { front(5.67, z, 0.49, 0.18, F + 0.76, -Math.PI / 2); front(5.67, z, 0.49, 0.58, F + 0.38, -Math.PI / 2, 1); } this.solid(5.92, -12.05, 0.64, 2.6);
    k.add(M('steel'), rbox(0.62, 0.9, 0.76, 0.006), 5.93, F + 0.45, -12.16); k.add(M('screen'), rbox(0.6, 0.012, 0.74, 0.004), 5.93, F + 0.906, -12.16); for (const [a, b] of [[-0.14, -0.18], [0.14, -0.18], [-0.14, 0.18], [0.14, 0.18]]) k.add(M('black'), new THREE.TorusGeometry(0.075, 0.004, 6, 32).rotateX(Math.PI / 2), 5.93 + a, F + 0.914, -12.16 + b); k.add(M('screen'), rbox(0.012, 0.42, 0.62, 0.006), 5.616, F + 0.45, -12.16); k.add(M('steel'), cyl(0.009, 0.009, 0.6, 12), 5.58, F + 0.72, -12.16, [Math.PI / 2, 0, 0]); for (let i = 0; i < 5; i++) k.add(M('black'), cyl(0.018, 0.02, 0.024, 16), 5.61, F + 0.83, -12.42 + i * 0.13, [0, 0, Math.PI / 2]);
    k.add(M('navy'), box(0.56, 0.77, 0.42), 5.95, F + 0.485, -12.77); k.add(M('counter'), metricUV(rbox(0.63, 0.04, 0.44, 0.006), 0.8), 5.925, y + 0.02, -12.77); front(5.67, -12.77, 0.42, 0.77, F + 0.485, -Math.PI / 2, 1);
    k.add(M('steel'), rbox(0.7, 1.78, 0.88, 0.012, 3), 5.88, F + 0.9, -13.47); k.add(M('black'), box(0.004, 1.7, 0.006), 5.529, F + 0.95, -13.47); k.add(M('black'), box(0.004, 0.008, 0.86), 5.529, F + 0.6, -13.47); for (const s of [-1, 1]) k.add(M('steel'), cyl(0.01, 0.01, 0.7, 12), 5.49, F + 1.15, -13.47 + s * 0.05); this.solid(5.88, -13.47, 0.72, 0.9);
    k.add(this.led, box(0.002, 0.018, 0.05), 5.612, F + 0.83, -11.86);
    // backsplash, upper cabinets, hood
    k.add(M('tile'), metricUV(box(0.012, 0.56, 2.16), 1), 6.232, y + 0.32, -11.9); k.add(M('tile'), metricUV(box(0.36, 0.56, 0.012), 1), 1.96, y + 0.32, IZ1 - 0.008); k.add(M('tile'), metricUV(box(2.5, 0.56, 0.012), 1), 4.98, y + 0.32, IZ1 - 0.008); k.add(M('navy'), box(0.34, 0.74, 1.56), 6.06, 2.42, -10.96); for (const z of [-10.44, -10.96, -11.48]) front(5.89, z, 0.52, 0.74, 2.42, -Math.PI / 2, 1); k.add(M('steel'), rbox(0.46, 0.07, 0.78, 0.006), 6.0, 2.02, -12.16); k.add(M('steel'), box(0.24, 0.9, 0.26), 6.1, 2.5, -12.16);
    k.add(M('oak'), metricUV(rbox(0.24, 0.03, 1.1), 0.7), 6.1, 2.05, -13.0 + 0.0, [0, 0, 0], [1, 1, 0.38]);
    // sink, tap, kettle, toaster, bowl of oranges
    k.add(M('steel'), rbox(0.62, 0.012, 0.42, 0.005), 2.9, y + 0.043, -10.47); k.add(M('screen'), box(0.54, 0.004, 0.34), 2.9, y + 0.0495, -10.47); k.add(M('steel'), tube([[2.9, y + 0.04, -10.25], [2.9, y + 0.3, -10.25], [2.9, y + 0.37, -10.32], [2.9, y + 0.33, -10.4]], 0.012, 40, 14)); k.add(M('steel'), rbox(0.02, 0.012, 0.08), 2.97, y + 0.08, -10.26);
    k.add(M('armchair'), turned([[0, 0], [0.09, 0], [0.105, 0.04], [0.085, 0.13], [0.03, 0.17], [0, 0.175]], 36), 5.93, F + 0.915, -12.34); k.add(M('black'), new THREE.TorusGeometry(0.075, 0.008, 8, 24, Math.PI), 5.93, F + 1.05, -12.34); k.add(M('steel'), rbox(0.17, 0.18, 0.28, 0.03, 4), 5.95, y + 0.13, -11.2);
    for (let i = 0; i < 4; i++) k.add(M('linen'), cyl(0.045 - i * 0.004, 0.045 - i * 0.004, 0.19 - i * 0.03, 24), 4.6 + i * 0.12, y + 0.135 - i * 0.015, -10.3);
    // island, stools, pendants
    k.add(M('oak'), metricUV(rbox(1.34, 0.84, 0.6, 0.006), 0.8), 3.7, F + 0.44, -12.46); k.add(M('counter'), metricUV(rbox(1.56, 0.045, 0.82, 0.008), 0.8), 3.7, F + 0.9, -12.52); this.solid(3.7, -12.5, 1.5, 0.76); k.add(M('oak'), turned([[0, 0], [0.09, 0], [0.17, 0.07], [0.16, 0.075], [0.08, 0.014], [0, 0.014]], 36), 3.95, F + 0.925, -12.5); for (const [a, b, c] of [[-0.05, 0, 0.055], [0.05, 0.03, 0.055], [0.0, -0.06, 0.055], [0.0, 0.01, 0.115]]) k.add(M('cushion'), new THREE.SphereGeometry(0.043, 18, 12), 3.95 + a, F + 0.925 + c, -12.5 + b);
    for (const x of [3.3, 4.1]) { k.add(M('walnut'), cyl(0.17, 0.165, 0.04, 32), x, F + 0.66, -13.12); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.785; k.add(M('black'), cyl(0.01, 0.01, 0.67, 10), x + Math.cos(a) * 0.15, F + 0.325, -13.12 + Math.sin(a) * 0.15, [Math.sin(a) * 0.09, 0, -Math.cos(a) * 0.09]); } k.add(M('black'), new THREE.TorusGeometry(0.155, 0.006, 6, 28).rotateX(Math.PI / 2), x, F + 0.22, -13.12); this.solid(x, -13.12, 0.3, 0.3); }
    for (const x of [3.25, 4.15]) { k.add(M('black'), cyl(0.004, 0.004, 0.6, 6), x, 2.78, -12.5); k.add(M('brass'), turned([[0.135, 0], [0.12, 0.07], [0.05, 0.14], [0.02, 0.16], [0, 0.16]], 36), x, 2.33, -12.5); k.add(this.glow.kitchen, new THREE.SphereGeometry(0.062, 20, 14), x, 2.32, -12.5); }
  }
  private bedroom(k: Kit) {
    const M = (n: Parameters<House['m']>[1]) => this.m('bed', n); this.rug(k, 'bed', -5.5, -16, 2.6, 2.6, '#c9bda6', '#7d8a86', '#a69a80');
    k.add(M('walnut'), metricUV(rbox(0.06, 1.1, 1.72, 0.015), 0.8), -7.78, F + 0.55, -16); k.add(M('walnut'), metricUV(rbox(2.05, 0.22, 1.66, 0.015), 0.8), -6.74, F + 0.22, -16); k.add(M('linen'), metricUV(rbox(1.98, 0.2, 1.58, 0.06, 4), 0.3), -6.74, F + 0.42, -16); k.add(M('quilt'), metricUV(rbox(1.4, 0.13, 1.72, 0.05, 4), 0.3), -6.4, F + 0.485, -16); k.add(M('linen'), metricUV(rbox(0.2, 0.145, 1.73, 0.05, 4), 0.3), -7.08, F + 0.487, -16); for (const z of [-16.4, -15.6]) k.add(M('linen'), metricUV(rbox(0.42, 0.15, 0.66, 0.07, 5), 0.3), -7.46, F + 0.6, z, [0, 0, -0.35]); this.solid(-6.74, -16, 2.1, 1.7);
    for (const z of [-14.9, -17.1]) { k.add(M('walnut'), metricUV(rbox(0.42, 0.5, 0.46, 0.01), 0.8), -7.55, F + 0.27, z); k.add(M('brass'), cyl(0.009, 0.012, 0.016, 14), -7.334, F + 0.36, z, [0, 0, Math.PI / 2]); this.solid(-7.55, z, 0.44, 0.48); this.tableLamp(k, 'bed', -7.5, F + 0.52, z, 'china'); } k.add(this.standby, box(0.002, 0.03, 0.08), -7.38, F + 0.57, -15.05); k.add(M('black'), rbox(0.08, 0.06, 0.12, 0.01), -7.422, F + 0.55, -15.05);
    k.add(M('oak'), metricUV(rbox(0.46, 0.84, 1.36, 0.008), 0.8, true), -2.51, F + 0.44, -16.5); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { k.add(M('oak'), metricUV(rbox(0.016, 0.24, 0.62, 0.004), 0.8, true), -2.745, F + 0.18 + i * 0.26, -16.5 + s * 0.33); k.add(M('black'), cyl(0.006, 0.006, 0.12, 8), -2.77, F + 0.18 + i * 0.26, -16.5 + s * 0.33, [Math.PI / 2, 0, 0]); } this.solid(-2.5, -16.5, 0.5, 1.38); k.add(M('mirror'), new THREE.CircleGeometry(0.34, 48), -2.285, F + 1.42, -16.5, [0, -Math.PI / 2, 0]); k.add(M('walnut'), new THREE.TorusGeometry(0.35, 0.014, 10, 60), -2.28, F + 1.42, -16.5, [0, -Math.PI / 2, 0]);
    this.curtains(k, 'bed', NORTH[0], IZ0, 1); this.plant(k, 'bed', -2.7, -17.4, 0.7);
  }
  private bath(k: Kit) {
    const M = (n: Parameters<House['m']>[1]) => this.m('bath', n); k.add(M('china'), rbox(2.84, 0.1, 0.74, 0.03, 4), -0.7, F + 0.53, -17.44); k.add(M('china'), box(2.82, 0.5, 0.03), -0.7, F + 0.25, -17.09); k.add(M('mirror'), rbox(2.6, 0.012, 0.54, 0.005), -0.7, F + 0.578, -17.45); this.solid(-0.7, -17.44, 2.86, 0.76); k.add(M('steel'), tube([[0.6, F + 0.75, -17.45], [0.48, F + 0.78, -17.45], [0.44, F + 0.72, -17.45]], 0.016, 20, 12));
    for (const f of [1, -1]) { const g = new THREE.PlaneGeometry(0.75, 1.75, 60, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, f * 0.035 * Math.sin(p.getX(i) * 60)); g.computeVertexNormals(); k.add(M('quilt'), metricUV(g, 0.3), 0.33, F + 1.16, -17.0, [0, f > 0 ? 0 : Math.PI, 0]); } k.add(M('steel'), cyl(0.011, 0.011, 2.86, 12), -0.7, F + 2.05, -17.0, [0, 0, Math.PI / 2]);
    k.add(M('china'), rbox(0.2, 0.36, 0.42, 0.03, 4), 0.63, F + 0.6, -15.9); k.add(M('china'), turned([[0, 0], [0.12, 0], [0.1, 0.16], [0.19, 0.36], [0.2, 0.4], [0, 0.4]], 36), 0.3, F, -15.9, [0, 0, 0], [1.15, 1, 0.95]); k.add(M('white'), cyl(0.205, 0.205, 0.03, 40), 0.3, F + 0.42, -15.9, [0, 0, 0], [1.15, 1, 0.95]); this.solid(0.42, -15.9, 0.6, 0.45);
    k.add(M('oak'), metricUV(rbox(0.48, 0.74, 1.0, 0.006), 0.8), -1.89, F + 0.4, -15.6); k.add(M('counter'), rbox(0.52, 0.035, 1.04, 0.006), -1.88, F + 0.79, -15.6); k.add(M('china'), turned([[0, 0], [0.1, 0], [0.2, 0.11], [0.19, 0.115], [0.09, 0.012], [0, 0.012]], 44), -1.87, F + 0.807, -15.6); k.add(M('steel'), tube([[-2.09, F + 0.81, -15.6], [-2.09, F + 1.02, -15.6], [-2.03, F + 1.06, -15.6], [-1.95, F + 1.0, -15.6]], 0.01, 30, 12)); this.solid(-1.88, -15.6, 0.54, 1.06);
    k.add(M('mirror'), box(0.01, 0.72, 0.82), -2.132, F + 1.43, -15.6); for (const s of [-1, 1]) { k.add(M('steel'), box(0.02, 0.76, 0.02), -2.128, F + 1.43, -15.6 + s * 0.42); k.add(M('steel'), box(0.02, 0.02, 0.86), -2.128, F + 1.43 + s * 0.37, -15.6); } k.add(M('steel'), rbox(0.05, 0.05, 0.7), -2.11, 2.3, -15.6); for (const s of [-1, 0, 1]) k.add(this.glow.bath, new THREE.SphereGeometry(0.052, 18, 12), -2.03, 2.28, -15.6 + s * 0.24);
    this.rug(k, 'bath', -0.7, -16.55, 0.95, 0.55, '#dcd8cc', '#b7bdb6', '#cfcabd'); k.add(M('steel'), cyl(0.008, 0.008, 0.6, 10), 0.68, F + 1.2, -14.95, [Math.PI / 2, 0, 0]); k.add(M('cushion'), metricUV(rbox(0.05, 0.62, 0.42, 0.02, 3), 0.2), 0.68, F + 0.92, -14.95);
  }
  private den(k: Kit, base: string) {
    const M = (n: Parameters<House['m']>[1]) => this.m('den', n); this.rug(k, 'den', 3.4, -15.7, 2.5, 1.8, '#25384a', '#c49a52', '#8a4030');
    k.add(M('oak'), metricUV(rbox(1.66, 0.04, 0.7, 0.008), 0.8, true), 3.5, F + 0.74, -17.46); for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(M('black'), box(0.03, 0.72, 0.03), 3.5 + s * 0.78, F + 0.36, -17.46 + t * 0.3); this.solid(3.5, -17.46, 1.68, 0.72);
    k.add(M('black'), rbox(0.62, 0.38, 0.025, 0.008), 3.55, F + 1.05, -17.6, [-0.05, 0, 0]); k.add(M('screen'), new THREE.PlaneGeometry(0.59, 0.34), 3.55, F + 1.052, -17.586, [-0.05, 0, 0]); k.add(M('black'), cyl(0.014, 0.014, 0.14, 12), 3.55, F + 0.82, -17.62); k.add(M('black'), rbox(0.24, 0.012, 0.17), 3.55, F + 0.767, -17.6); k.add(M('black'), rbox(0.43, 0.016, 0.13, 0.004), 3.55, F + 0.77, -17.3); k.add(this.standby, box(0.012, 0.004, 0.002), 3.82, F + 0.875, -17.58); k.add(M('linen'), rbox(0.21, 0.02, 0.29, 0.003), 4.08, F + 0.77, -17.38, [0, -0.2, 0]);
    k.add(M('brass'), cyl(0.075, 0.08, 0.018, 28), 2.86, F + 0.77, -17.56); k.add(M('brass'), tube([[2.86, F + 0.78, -17.56], [2.86, F + 1.12, -17.58], [2.86, F + 1.24, -17.52], [2.86, F + 1.21, -17.45]], 0.007, 30, 10)); k.add(M('brass'), turned([[0.085, 0], [0.06, 0.07], [0.02, 0.09], [0, 0.09]], 32), 2.86, F + 1.13, -17.44); k.add(this.glow.den, new THREE.SphereGeometry(0.03, 14, 10), 2.86, F + 1.14, -17.44);
    k.at(3.45, F, -16.62, [0, 2.75, 0], () => { k.add(M('armchair'), metricUV(rbox(0.5, 0.08, 0.48, 0.03, 4), 0.25), 0, 0.47, 0); k.add(M('armchair'), metricUV(rbox(0.46, 0.5, 0.06, 0.03, 4), 0.25), 0, 0.82, -0.24, [-0.12, 0, 0]); k.add(M('steel'), cyl(0.022, 0.022, 0.34, 16), 0, 0.26, 0); for (let i = 0; i < 5; i++) { const a = i * 1.2566; k.add(M('black'), rbox(0.3, 0.025, 0.04), Math.cos(a) * 0.15, 0.09, Math.sin(a) * 0.15, [0, -a, 0]); k.add(M('black'), new THREE.SphereGeometry(0.03, 12, 8), Math.cos(a) * 0.29, 0.032, Math.sin(a) * 0.29); } }); this.solid(3.45, -16.62, 0.5, 0.5);
    this.shelf(k, 'den', 6.07, -16.6, -Math.PI / 2, 1.6, 2.1, 5, 20); this.shelf(k, 'den', 1.03, -16.6, Math.PI / 2, 1.3, 1.1, 3, 40);
    // globe of the Moon on the low shelf, a reading chair, a chart of the lunar near side
    const moon = this.art(base + 'moon-color.webp'); k.add(this.lit('den', 'moon', { map: moon, roughness: 0.55 }), new THREE.SphereGeometry(0.16, 40, 28), 1.05, F + 1.36, -16.3, [0.1, 1.2, 0]); k.add(M('brass'), new THREE.TorusGeometry(0.176, 0.006, 8, 48), 1.05, F + 1.36, -16.3, [0, 0.4, 0]); k.add(M('walnut'), cyl(0.05, 0.09, 0.075, 28), 1.05, F + 1.145, -16.3);
    k.at(5.4, F, -14.9, [0, -2.5, 0], () => { k.add(M('quilt'), metricUV(rbox(0.78, 0.22, 0.76, 0.05, 4), 0.25), 0, 0.3, 0); k.add(M('quilt'), metricUV(rbox(0.74, 0.62, 0.18, 0.07, 4), 0.25), 0, 0.68, -0.3, [-0.16, 0, 0]); for (const s of [-1, 1]) k.add(M('quilt'), metricUV(rbox(0.13, 0.26, 0.72, 0.05, 4), 0.25), s * 0.36, 0.48, 0); k.add(M('quilt'), metricUV(rbox(0.52, 0.12, 0.6, 0.05, 4), 0.25), 0, 0.45, 0.06); for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(M('walnut'), cyl(0.02, 0.014, 0.2, 10), s * 0.3, 0.1, t * 0.28); }); this.solid(5.4, -14.9, 0.8, 0.8);
    this.frame(k, 'den', this.art(base + 'moon-color.webp', 1, 0), 1.4, 0.7, 4.3, 2.0, P0 - 0.004, Math.PI); this.curtains(k, 'den', NORTH[2], IZ0, 1);
    k.add(M('brass'), cyl(0.09, 0.09, 0.03, 32), 3.4, C - 0.015, -15.9); k.add(this.glow.den, new THREE.SphereGeometry(0.15, 32, 20), 3.4, C - 0.17, -15.9);
  }

  private doors() {
    const w = (DOOR.x1 - DOOR.x0) / 2 - 0.012, h = DOOR.y1 - F - 0.03, glass = new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.04, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }), wm = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.5 }), dk = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.4, metalness: 0.5 });
    for (const s of [-1, 1]) { const g = new THREE.Group(), k = new Kit(), q = -s; for (const [M, z] of [[wm, 0.0115], [this.m('living', 'white'), -0.0115]] as [THREE.Material, number][]) { for (const x of [0.05, w - 0.05]) k.add(M, rbox(0.1, h, 0.023, 0.003), q * x, h / 2, z); k.add(M, rbox(w, 0.22, 0.023, 0.003), q * w / 2, 0.11, z); k.add(M, rbox(w, 0.1, 0.023, 0.003), q * w / 2, h - 0.05, z); for (const y of [0.85, 1.48]) k.add(M, box(w - 0.18, 0.024, 0.016), q * w / 2, y, z * 0.7); k.add(M, box(0.024, h - 0.3, 0.016), q * w / 2, h / 2 + 0.05, z * 0.7); } k.add(glass, new THREE.PlaneGeometry(w - 0.18, h - 0.32), q * w / 2, h / 2 + 0.06, 0); for (const z of [-1, 1]) { k.add(dk, rbox(0.035, 0.2, 0.01), q * (w - 0.05), 1.0, z * 0.028); k.add(dk, rbox(0.12, 0.016, 0.016, 0.005), q * (w - 0.09), 1.03, z * 0.06); k.add(dk, cyl(0.008, 0.008, 0.04, 10), q * (w - 0.045), 1.03, z * 0.045, [Math.PI / 2, 0, 0]); }
      g.add(k.build()); g.position.set(s < 0 ? DOOR.x0 + 0.004 : DOOR.x1 - 0.004, F + 0.015, -10.09); this.group.add(g); this.leaves.push(g); this.doorObjs.push(g); }
  }
  get doorMoving() { return Math.abs((this.doorOpen ? 1 : 0) - this.swing) > 0.01; }
  toggleDoor() { this.doorOpen = !this.doorOpen; if (this.doorOpen) this.doorBox.x0 = this.doorBox.x1 = 999; }
  /** Door leaves as solid lines on the floor. The back doors move as they swing; the inner ones stand open. */
  doorLines: Seg[] = [{ x0: DOOR.x0, z0: -10.09, x1: 0, z1: 0 }, { x0: DOOR.x1, z0: -10.09, x1: 0, z1: 0 }, ...INNER.map(([, b]) => ({ x0: b - 0.02, z0: P0 - 0.01, x1: b - 0.02 - 0.86 * Math.cos(1.72), z1: P0 - 0.01 - 0.86 * Math.sin(1.72) }))];
  private solidDoors() { const w = (DOOR.x1 - DOOR.x0) / 2, a = this.swing * 1.62; for (const i of [0, 1]) { const d = this.doorLines[i]; d.x1 = d.x0 + (i ? -1 : 1) * w * Math.cos(a); d.z1 = d.z0 - w * Math.sin(a); } if (!this.doorOpen && this.swing < 0.05) { this.doorBox.x0 = DOOR.x0; this.doorBox.x1 = DOOR.x1; } }
  private plates() {
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.4 }), y = F + 1.12, add = (light: LightId, room: RoomId | null, x: number, z: number, nz: number) => {
      const g = new THREE.Group(), m = room ? this.m(room, 'white') : white, plate = new THREE.Mesh(rbox(0.078, 0.122, 0.008, 0.003), m), rocker = new THREE.Mesh(rbox(0.034, 0.066, 0.012, 0.002), m); rocker.position.z = 0.006; g.add(plate, rocker); if (room) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 10), this.standby); l.position.set(0, -0.045, 0.0046); g.add(l); } g.position.set(x, y, z + nz * 0.004); g.rotation.y = nz > 0 ? 0 : Math.PI; this.group.add(g); this.switches.push({ light, pos: g.position.clone(), normal: new THREE.Vector3(0, 0, nz), group: g, rocker }); };
    for (const [i, l] of (['living', 'porch', 'strings'] as LightId[]).entries()) add(l, 'living', 0.08 + i * 0.14, IZ1, -1); add('porch', null, 0.62, HOUSE.z1, 1); add('strings', null, 0.76, HOUSE.z1, 1);
    add('kitchen', 'kitchen', 2.68, P1, 1); add('bed', 'bed', -3.88, P0, -1); add('bath', 'bath', -1.38, P0, -1); add('den', 'den', 1.32, P0, -1);
  }
  /** `level` is each light's dimmer, 0 to 1. */
  update(dt: number, level: Record<LightId, number>) {
    this.swing += ((this.doorOpen ? 1 : 0) - this.swing) * (1 - Math.exp(-dt * 6)); this.leaves.forEach((g, i) => { g.rotation.y = (i ? -1 : 1) * this.swing * 1.62; }); this.solidDoors();
    for (const id of Object.keys(ROOMS) as RoomId[]) { const R = ROOMS[id], c = this.uni[id].uLC.value as THREE.Vector3[], src = [id, id, ...R.near.flatMap((n) => [n, n])] as RoomId[]; for (let i = 0; i < 4; i++) { const s = src[i]; if (!s) continue; const S = ROOMS[s], l = (level[s] ?? 0) * S.power; c[i].set(S.color[0] * l, S.color[1] * l, S.color[2] * l); } const l = 0.006 + (level[id] ?? 0); this.glow[id].color.setRGB(3.6 * l * R.color[0], 3.6 * l * R.color[1], 3.6 * l * R.color[2]); }
    for (const s of this.switches) s.rocker.rotation.x = (level[s.light] ?? 0) > 0.5 ? -0.13 : 0.13;
  }
}
