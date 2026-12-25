import { damp, lawnSoil, light } from './traced';
import * as THREE from 'three';
import { Kit, box, canvasTex, cyl, metricUV, rbox, tube, turned } from '../core/kit';
import { rng, fbm, lerp } from '../core/noise';
import { recipes, scanned, type Surface } from '../core/surfaces';
import { Grass, Trees, wind } from './plants';
import { type Seg, House, HOUSE, LIGHTS, type LightId } from './house';
import { EYE, seen, type NightLight } from '../sky/light';

export interface Box2 { x0: number; x1: number; z0: number; z1: number; y0?: number; y1?: number }
export const PAD = 2.3; // half-width of the paved observing pad
export const SHED = { x0: 6, x1: 11.2, z0: -3.2, z1: 1.8, h: 2.7, door: [-1.65, 0.25] as const, floor: 0.045 };
export const TABLE = { x: 10.6, z: -0.7, h: 0.78, w: 0.95, l: 3.6 };

const std = (s: Surface | null, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ ...(s ?? {}), ...o });

export class Yard {
  group = new THREE.Group();
  colliders: Box2[] = []; doors: Seg[] = [];
  grass!: Grass;
  moon = new THREE.DirectionalLight(0xb9ccff, 0); private hemi = new THREE.HemisphereLight(0x5f7fb8, 0x1c1a16, 0.1);
  porch: THREE.PointLight[] = []; private room!: THREE.SpotLight; strings: THREE.PointLight[] = [];
  lamp = new THREE.SpotLight(0xffd9ac, 0, 7, 0.95, 0.7, 1.6); private lampFill = new THREE.PointLight(0xffd9ac, 0, 6, 1.8);
  private flood = new THREE.SpotLight(0xe8f0ff, 0, 60, 0.5, 0.5, 1.1);
  private mBulb = new THREE.MeshBasicMaterial({ color: 0xffc27a }); private mSconce = new THREE.MeshBasicMaterial({ color: 0xffd6a0 }); private mLamp = new THREE.MeshBasicMaterial({ color: 0xffe0b0 }); private mStrip = new THREE.MeshBasicMaterial({ color: 0xff2200 }); private mFlood = new THREE.MeshBasicMaterial({ color: 0xffffff }); private mEmber = new THREE.MeshBasicMaterial({ color: 0xff5a1e }); private mMast = new THREE.MeshBasicMaterial({ color: 0xff2211 }); private mNeighbour!: THREE.MeshBasicMaterial;
  house = new House(); private spill!: THREE.SpotLight;
  /** Which lights are switched on, and how bright each one is right now as it warms up or fades. */
  on: Record<LightId | 'flood', 0 | 1> = { porch: 1, strings: 1, living: 1, kitchen: 1, den: 1, bed: 0, bath: 0, flood: 0 }; shed: 0 | 1 | 2 = 2; now = { porch: 1, strings: 1, living: 1, kitchen: 1, den: 1, bed: 0, bath: 0, lamp: 1, red: 0, flood: 0 };
  /** direction from the pad to the steady red light on the radio mast, handy for lining up a finder */
  mast = new THREE.Vector3(-250, 62, 560);
  shedSwitch = new THREE.Vector3(SHED.x0 + 0.09, 1.32, SHED.door[1] + 0.3);

  inShed(x: number, z: number) { return x > SHED.x0 - 0.1 && x < SHED.x1 && z > SHED.z0 && z < SHED.z1; }
  /** Level surfaces things can rest on. */
  floors(): Box2[] { const H = HOUSE, S = SHED; return [{ x0: -40, x1: 40, z0: -40, z1: 40, y1: 0 }, { x0: -PAD, x1: PAD, z0: -PAD, z1: PAD, y1: 0.035 }, { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1 + 0.05, y1: H.floor }, { x0: -6, x1: 4.4, z0: -10, z1: -6.4, y1: 0.36 }, { x0: -2.6, x1: 0.6, z0: -6.4, z1: -6.05, y1: 0.18 }, { x0: S.x0 - 0.05, x1: S.x1 + 0.05, z0: S.z0 - 0.05, z1: S.z1 + 0.05, y1: S.floor }]; }
  ground(x: number, z: number) {
    if (z <= -9.9 && z > HOUSE.z0 && x > HOUSE.x0 && x < HOUSE.x1) return HOUSE.floor;
    if (z < -6.4 && z > -10 && x > -6 && x < 4.4) return 0.36;
    if (z >= -6.4 && z < -6.05 && x > -2.6 && x < 0.6) return 0.18;
    if (this.inShed(x, z)) return SHED.floor;
    if (Math.abs(x) < PAD && Math.abs(z) < PAD) return 0.035;
    return 0;
  }

  build(base: string) {
    const lawn = scanned('soil'), pav = scanned('pave'), conc = recipes.concrete(), slab = scanned('slab'), bark = recipes.bark();
    const deckS = scanned('deck'), fenceS = recipes.planks(5, [0.27, 0.22, 0.18], [0.4, 0.34, 0.28], 0.02), sidingS = recipes.siding(), roofS = scanned('roof');
    const mPave = damp(std(pav, { color: 0xe2dfd8, normalScale: new THREE.Vector2(1.9, 1.9) }), 0.5), mConc = std(conc), mSlab = std(slab, { color: 0xa9b2c4 }), mTimber = std(scanned('oak', 0.8), { color: 0x7d6a5a, roughness: 1 }), mDeck = damp(std(deckS, { color: 0x9fa6a4 }), 0.3), mFence = std(fenceS), mSide = std(sidingS), mRoof = std(roofS), mBark = std(bark), mTrim = std(null, { color: 0xc9c6bd, roughness: 0.6 }), mDark = std(null, { color: 0x15171a, roughness: 0.45, metalness: 0.5 });
    const mStone = damp(std(conc, { color: 0x9a948c }), 0.85), mGreen = std(null, { color: 0x1d3a2c, roughness: 0.55 }), mSoil = std(scanned('soil'), { color: 0x6e5a4c }), mTerr = std(conc, { color: 0xb0623f });

    // ground: lawn texture out to the fence, then rolling dark fields to the horizon
    for (const t of [lawn.map, lawn.normalMap, lawn.roughnessMap]) t.repeat.set(20, 20);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), lawnSoil(std(lawn, { color: 0xc4e0b4 }))); g.receiveShadow = true; this.group.add(g);
    this.horizon();

    const k = new Kit();
    // observing pad, chamfered so its edge reads under raking light
    k.add(mPave, metricUV(rbox(PAD * 2, 0.07, PAD * 2, 0.02), PAD * 2 / 2)); 
    for (let i = 0; i < 6; i++) k.add(mStone, new THREE.CylinderGeometry(0.3 + (i % 2) * 0.05, 0.33, 0.05, 9), -1 + Math.sin(i * 1.7) * 0.18, 0.012, -2.95 - i * 0.55, [0, i, 0]);
    // deck
    k.add(mDeck, metricUV(box(10.4, 0.05, 3.6), 1, false), -0.8, 0.335, -8.2); k.add(mDeck, metricUV(box(10.4, 0.3, 0.04), 1, true), -0.8, 0.17, -6.42);
    k.add(mDeck, metricUV(box(3.2, 0.04, 0.36), 1, true), -1, 0.16, -6.22); k.add(mDeck, metricUV(box(3.2, 0.14, 0.03), 1, true), -1, 0.07, -6.06);
    const rail = (x0: number, x1: number, z0: number, z1: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0), n = Math.round(L / 0.115);
      k.at((x0 + x1) / 2, 0, (z0 + z1) / 2, [0, -a, 0], () => {
        k.add(mTimber, metricUV(rbox(L + 0.1, 0.04, 0.12, 0.006), 1, true), 0, 1.3, 0); k.add(mTimber, metricUV(box(L, 0.05, 0.04), 1, true), 0, 0.48, 0);
        for (let i = 1; i < n; i++) k.add(mDark, box(0.014, 0.8, 0.014), -L / 2 + i * L / n, 0.89, 0);
        for (const s of [-1, 1]) k.add(mTimber, metricUV(rbox(0.09, 1.02, 0.09, 0.006), 1), s * L / 2, 0.85, 0);
      });
    };
    rail(-6, -2.7, -6.45, -6.45); rail(0.7, 4.4, -6.45, -6.45); rail(-6, -6, -9.9, -6.45); rail(4.4, 4.4, -9.9, -6.45);
    this.colliders.push({ x0: -6.1, x1: -2.6, z0: -6.55, z1: -6.35, y1: 1.3 }, { x0: 0.6, x1: 4.5, z0: -6.55, z1: -6.35, y1: 1.3 }, { x0: -6.1, x1: -5.9, z0: -10, z1: -6.4, y1: 1.3 }, { x0: 4.3, x1: 4.5, z0: -10, z1: -6.4, y1: 1.3 });

    this.houseShell(k, mSide, mTrim, mRoof, mDark, mConc); this.house.build(mSide, mTrim, base); this.group.add(this.house.group); this.colliders.push(...this.house.colliders); this.doors.push(...this.house.doorLines);
    this.fence(k, mFence);
    this.props(k, { mStone, mDeck: mTimber, mDark, mGreen, mTerr, mSoil, mTrim, mRoof, mFence });
    this.table(k, mTimber); this.gearShed(k, { mFence, mDeck: mTimber, mDark, mTrim, mRoof, mSlab, mGreen, mStone });
    this.group.add(k.build());

    const trees = new Trees(mBark);
    bark.map.repeat.set(1, 1);
    trees.leafy(-9.6, 8.6, 8.5, 21); trees.leafy(-15.5, -1, 9.5, 33); trees.leafy(15.5, 4, 8.5, 45); trees.leafy(5, 18.5, 6, 52, 0.9);
    for (const [x, z, h, s] of [[14.4, 12.2, 7.5, 3], [16, 12.5, 9, 4], [15.8, -4, 11, 5], [-15.5, 13, 10, 6], [-4.5, 18.5, 6.5, 7], [-8, 21, 7.5, 8], [11.5, 20, 8, 9], [-15.6, -13, 12, 10], [16.5, -12, 11, 11]] as const) trees.conifer(x, z, h, s);
    trees.bush(-7.2, -9.3, 0.75, 1); trees.bush(-8.4, -9.4, 0.6, 2); trees.bush(5.4, -9.4, 0.7, 3); trees.bush(-11.6, 2, 0.7, 4); trees.bush(-11.7, 3.3, 0.55, 5);
    this.group.add(trees.group); this.colliders.push({ x0: -9.85, x1: -9.35, z0: 8.35, z1: 8.85 }); // the one tree inside the fence

    this.grass = new Grass((x, z) => Math.abs(x) < 12.4 && z > -9.8 && z < 13.9 && !(Math.abs(x) < PAD + 0.02 && Math.abs(z) < PAD + 0.02) && !(z < -6.0 && x > -6.1 && x < 4.5) && !(x > 5.85 && x < 11.35 && z > -3.35 && z < 1.95) && !(x > 2 && x < 6 && Math.abs(z + 0.7) < 0.48 && ((x - 2.62) % 0.92 + 0.92) % 0.92 < 0.74) && Math.hypot(x + 6.2, z - 6.6) > 0.95 && !(x > -11.9 && x < -9.6 && z > -6.4 && z < -2.2)
      && !(Math.abs(x + 1) < 0.45 && z < -2.6 && z > -6 && Math.abs(((z + 2.95) / -0.55) % 1 - 0) < 0.45), -12.4, 12.4, -9.8, 13.9);
    this.group.add(this.grass.group);
    this.lights(mDark);
  }

  private houseShell(k: Kit, side: THREE.Material, trim: THREE.Material, roof: THREE.Material, dark: THREE.Material, conc: THREE.Material) {
    const X0 = -8, X1 = 6.4, Z = -10, D = 8, H = 3.15, cx = (X0 + X1) / 2, W = X1 - X0;
    k.add(conc, metricUV(box(W + 0.05, 0.34, D + 0.05), 2), cx, 0.17, Z - D / 2);
    const rise = 2.35, half = D / 2 + 0.55, sl = Math.hypot(rise, half), an = Math.atan2(rise, half), top = H + 0.3;
    for (const s of [-1, 1]) k.add(roof, metricUV(box(W + 0.9, 0.09, sl + 0.02), 2.2), cx, top + rise / 2 - 0.02, Z - D / 2 + s * half / 2, [s * an, 0, 0]);
    const gable = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise * 0.9)]);
    for (const x of [X0, X1 - 0.1]) k.add(side, metricUV(new THREE.ExtrudeGeometry(gable, { depth: 0.1, bevelEnabled: false }), 1.1), x, top, Z - D / 2, [0, Math.PI / 2, 0]);
    k.add(trim, box(W + 0.9, 0.2, 0.04), cx, top - 0.02, Z + 0.55); k.add(trim, box(W + 0.9, 0.03, 0.55), cx, top - 0.1, Z + 0.28);
    k.add(trim, new THREE.CylinderGeometry(0.07, 0.07, W + 0.8, 10, 1, false, 0, Math.PI), cx, top + 0.05, Z + 0.62, [0, 0, Math.PI / 2]);
    k.add(trim, cyl(0.04, 0.04, H, 10), X1 - 0.12, H / 2 + 0.3, Z + 0.07); for (const x of [X0, X1]) k.add(trim, box(0.12, H, 0.12), x, H / 2 + 0.3, Z);
    k.add(conc, metricUV(box(0.8, 2.6, 0.8), 1), 3.6, top + 1.7, Z - 5.6); k.add(dark, box(0.9, 0.08, 0.9), 3.6, top + 3.02, Z - 5.6);

    const SC = 2.28; for (const x of [-2.35, 0.3]) {
      k.add(dark, rbox(0.1, 0.16, 0.03), x, SC + 0.14, Z + 0.03); k.add(dark, tube([[x, SC + 0.18, Z + 0.03], [x, SC + 0.26, Z + 0.1], [x, SC + 0.22, Z + 0.17]], 0.01), 0, 0, 0);
      k.add(dark, turned([[0.02, 0.1], [0.085, 0.02], [0.085, 0.01], [0, 0.01]], 6), x, SC + 0.12, Z + 0.17); k.add(dark, turned([[0, -0.01], [0.05, -0.01], [0.055, 0]], 6), x, SC - 0.08, Z + 0.17);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.add(dark, box(0.007, 0.21, 0.007), x + Math.sin(a) * 0.066, SC + 0.02, Z + 0.17 + Math.cos(a) * 0.066); }
      k.add(this.mSconce, cyl(0.026, 0.026, 0.12, 12), x, SC, Z + 0.17);
      const l = new THREE.PointLight(0xffc68c, 0, 18, 1.8); l.position.set(x, SC, Z + 0.3); this.shadowed(l, 512); this.porch.push(l); this.group.add(l);
    }
  }
  private fence(k: Kit, m: THREE.Material) {
    const r = rng(9), run = (x0: number, z0: number, x1: number, z1: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0), a = -Math.atan2(z1 - z0, x1 - x0), n = Math.round(L / 0.145);
      k.at(x0, 0, z0, [0, a, 0], () => {
        for (let i = 0; i < n; i++) { const g = metricUV(box(0.135, 1.75, 0.02), 0.7), uv = g.attributes.uv, o = Math.floor(r() * 5) / 5 + 0.03; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 0.95 + o + 0.1, uv.getY(j) + r() * 0.001 + o); k.add(m, g, (i + 0.5) * L / n, 0.93 + (r() - 0.5) * 0.02, 0, [(r() - 0.5) * 0.012, 0, (r() - 0.5) * 0.008]); }
        for (const y of [0.35, 1.5]) k.add(m, metricUV(box(L, 0.09, 0.04), 1, true), L / 2, y, 0.035); for (let i = 0; i <= Math.round(L / 2.4); i++) k.add(m, metricUV(rbox(0.1, 1.95, 0.1, 0.01), 0.7), i * L / Math.round(L / 2.4), 0.97, 0.06);
      });
    };
    run(12.6, 14.1, -12.6, 14.1); run(-12.6, 14.1, -12.6, -11); run(12.6, -11, 12.6, 14.1); run(-12.6, -11, -8, -11); run(6.4, -11, 12.6, -11);
    this.colliders.push({ x0: -13, x1: 13, z0: 13.9, z1: 15 }, { x0: -13.5, x1: -12.4, z0: -12, z1: 15 }, { x0: 12.4, x1: 13.5, z0: -12, z1: 15 }, { x0: -13, x1: -8, z0: -12, z1: -10.8 }, { x0: 6.4, x1: 13, z0: -12, z1: -10.8 });
  }
  private table(k: Kit, wood: THREE.Material) {
    const { x, z, h, w, l } = TABLE;
    k.add(wood, metricUV(rbox(w, 0.045, l, 0.006), 0.8, false), x, h - 0.0225, z); for (const s of [-1, 1]) k.add(wood, metricUV(box(0.03, 0.09, l - 0.2), 0.8), x + s * (w / 2 - 0.1), h - 0.09, z);
    for (const s of [-1, 1]) { for (const t of [-1, 1]) k.add(wood, metricUV(rbox(0.08, h, 0.08, 0.006), 0.8), x + t * (w / 2 - 0.1), h / 2 - 0.03, z + s * (l / 2 - 0.25), [0, 0, 0]); k.add(wood, metricUV(box(w - 0.2, 0.08, 0.04), 0.8, true), x, 0.2, z + s * (l / 2 - 0.25)); }
    k.add(wood, metricUV(box(0.5, 0.03, l - 0.55), 0.8), x, 0.255, z);
    this.colliders.push({ x0: x - w / 2 - 0.05, x1: x + w / 2 + 0.05, z0: z - l / 2 - 0.05, z1: z + l / 2 + 0.05, y1: h });
  }
  /** The walk-in shed: open double doors facing the pad, white tubes and red strips inside. */
  private gearShed(k: Kit, m: Record<string, THREE.Material>) {
    const S = SHED, W = S.x1 - S.x0, D = S.z1 - S.z0, cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2, H = S.h, T = 0.09, [d0, d1] = S.door, dh = 2.08, wall = (x: number, y: number, z: number, w: number, h: number, d: number, solid = true) => { k.add(m.mFence, metricUV(box(w, h, d), 0.9), x, y, z); if (solid) this.colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); };
    k.add(m.mSlab, metricUV(box(W + 0.1, S.floor * 2, D + 0.1), 2.4), cx, 0, cz);
    wall(cx, H / 2, S.z0, W + T, H, T); wall(cx, H / 2, S.z1, W + T, H, T); wall(S.x1, H / 2, cz, T, H, D); wall(S.x0, H / 2, (S.z0 + d0) / 2, T, H, d0 - S.z0); wall(S.x0, H / 2, (d1 + S.z1) / 2, T, H, S.z1 - d1); wall(S.x0, (H + dh) / 2, (d0 + d1) / 2, T, H - dh, d1 - d0, false);
    // framing, door trim and the two open leaves
    for (const z of [S.z0 + 0.09, S.z1 - 0.09]) for (let i = 0; i <= 6; i++) k.add(m.mDeck, metricUV(box(0.045, H, 0.09), 0.8), S.x0 + 0.1 + i * (W - 0.2) / 6, H / 2, z); for (let i = 0; i <= 5; i++) k.add(m.mDeck, metricUV(box(0.09, H, 0.045), 0.8), S.x1 - 0.09, H / 2, S.z0 + 0.1 + i * (D - 0.2) / 5);
    for (const z of [d0, d1]) k.add(m.mTrim, rbox(T + 0.05, dh, 0.08, 0.006), S.x0, dh / 2, z); k.add(m.mTrim, rbox(T + 0.05, 0.1, d1 - d0 + 0.16, 0.006), S.x0, dh + 0.04, (d0 + d1) / 2);
    for (const [z, a, s] of [[d0, 0.32, -1], [d1, -0.32, 1]] as const) k.at(S.x0 - 0.06, 0, z, [0, a, 0], () => { const L = (d1 - d0) / 2; k.add(m.mGreen, rbox(0.035, dh - 0.06, L, 0.004), 0, dh / 2 + 0.02, s * L / 2); for (const y of [0.35, 1.05, 1.75]) k.add(m.mGreen, rbox(0.05, 0.1, L - 0.04, 0.004), -0.008, y, s * L / 2); for (const y of [0.4, 1.7]) k.add(m.mDark, rbox(0.012, 0.03, 0.3, 0.003), -0.04, y, s * 0.16); k.add(m.mDark, rbox(0.03, 0.14, 0.02, 0.006), -0.045, 1.05, s * (L - 0.08)); });
    { const L = (d1 - d0) / 2, c = (z: number, a: number, s: number) => ({ x0: S.x0 - 0.06, z0: z, x1: S.x0 - 0.06 + s * L * Math.sin(a), z1: z + s * L * Math.cos(a) }); this.doors.push(c(d0, 0.32, -1), c(d1, -0.32, 1)); }
    // roof: ridge runs away from the pad, open to the rafters
    const rise = 0.85, half = D / 2 + 0.3, sl = Math.hypot(rise, half), an = Math.atan2(rise, half); for (const s of [-1, 1]) { k.add(m.mRoof, metricUV(box(W + 0.6, 0.05, sl), 2), cx, H + rise / 2 + 0.03, cz + s * half / 2, [s * an, 0, 0]); k.add(m.mFence, metricUV(box(W + 0.58, 0.02, sl - 0.02), 0.9), cx, H + rise / 2 - 0.004, cz + s * half / 2, [s * an, 0, 0]); for (let i = 0; i <= 5; i++) k.add(m.mDeck, metricUV(box(0.045, 0.09, sl - 0.1), 0.8), S.x0 + 0.2 + i * (W - 0.4) / 5, H + rise / 2 - 0.045, cz + s * half / 2, [s * an, 0, 0]); }
    const gable = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise * 0.95)]); for (const x of [S.x0 - T / 2, S.x1 - T / 2]) k.add(m.mFence, metricUV(new THREE.ExtrudeGeometry(gable, { depth: T, bevelEnabled: false }), 0.9), x, H - 0.01, cz, [0, Math.PI / 2, 0]);
    // white tubes overhead; red strips round the walls and along the bench
    for (const z of [cz - 0.75, cz + 0.75]) { k.add(m.mTrim, rbox(2.5, 0.05, 0.13, 0.01), cx, H - 0.03, z); k.add(this.mLamp, box(2.4, 0.028, 0.05), cx, H - 0.065, z); }
    for (const z of [S.z0 + 0.15, S.z1 - 0.15]) { k.add(m.mDark, box(W - 0.4, 0.03, 0.03), cx, H - 0.22, z); k.add(this.mStrip, box(W - 0.44, 0.012, 0.012), cx, H - 0.24, z); } k.add(m.mDark, box(0.03, 0.03, D - 0.4), S.x1 - 0.15, H - 0.22, cz); k.add(this.mStrip, box(0.012, 0.012, D - 0.44), S.x1 - 0.15, H - 0.24, cz); k.add(this.mStrip, box(0.01, 0.012, TABLE.l - 0.1), TABLE.x - TABLE.w / 2 + 0.03, TABLE.h - 0.052, TABLE.z);
    // three-way switch just inside the door
    const q = this.shedSwitch; k.add(m.mTrim, rbox(0.012, 0.15, 0.1, 0.004), q.x - 0.03, q.y, q.z); k.add(m.mDark, rbox(0.02, 0.04, 0.04, 0.004), q.x - 0.02, q.y + 0.028, q.z); k.add(this.mStrip, box(0.012, 0.01, 0.03), q.x - 0.018, q.y - 0.03, q.z);
    // a small shelf and a hook beside the switch, for the things you grab on the way out
    k.add(m.mDeck, metricUV(rbox(0.17, 0.02, 0.74, 0.004), 0.8), S.x0 + 0.15, 1.12, d1 + 0.98); for (const z of [-0.19, 0.43]) k.add(m.mDark, rbox(0.13, 0.05, 0.014, 0.003), S.x0 + 0.13, 1.09, d1 + 0.86 + z); k.add(m.mDark, rbox(0.045, 0.012, 0.014, 0.004), S.x0 + 0.085, 1.68, d1 + 0.86); k.add(m.mDark, rbox(0.01, 0.026, 0.014, 0.003), S.x0 + 0.105, 1.69, d1 + 0.86);
    // shelf over the bench with odds and ends, and a stool
    const r = rng(41); k.add(m.mDeck, metricUV(rbox(0.3, 0.03, 3.2, 0.004), 0.8), S.x1 - 0.22, 1.66, TABLE.z); for (const z of [-1.4, 0, 1.4]) k.add(m.mDark, rbox(0.24, 0.02, 0.025), S.x1 - 0.2, 1.62, TABLE.z + z);
    const tins = [m.mGreen, m.mStone, m.mDark, m.mTrim]; for (let i = 0, z = TABLE.z - 1.5; z < TABLE.z + 1.45; i++) { const w = 0.1 + r() * 0.16, h = 0.1 + r() * 0.16; if (r() < 0.3) k.add(tins[i % 4], cyl(w * 0.42, w * 0.42, h, 24), S.x1 - 0.22, 1.675 + h / 2, z + w / 2); else k.add(tins[i % 4], rbox(0.2, h, w, 0.006), S.x1 - 0.22, 1.675 + h / 2, z + w / 2, [0, (r() - 0.5) * 0.1, 0]); z += w + 0.04 + r() * 0.12; }
    for (let i = 0; i < 4; i++) { const x = 3.0 + i * 0.92; k.add(m.mStone, metricUV(rbox(0.7, 0.05, 0.86, 0.02), 1.2), x - 0.02 + (i % 2) * 0.03, 0.008, -0.7 + ((i * 7) % 3 - 1) * 0.03, [0, (i % 2 - 0.5) * 0.05, 0]); }
  }
  /** A printed star chart for the wall, drawn from the same catalogue as the sky. */
  poster(stars: { dir: THREE.Vector3; mag: number; name: string }[], lines: THREE.BufferAttribute) {
    const N = 1024, map = (x: number, y: number, z: number): [number, number] | null => { const dec = Math.asin(z), r = (Math.PI / 2 - dec) / 2.1 * 470; return dec < -0.55 ? null : [512 - Math.cos(Math.atan2(y, x)) * r, 512 + Math.sin(Math.atan2(y, x)) * r]; };
    const t = canvasTex(N, N, (c) => { c.fillStyle = '#16304a'; c.fillRect(0, 0, N, N); c.strokeStyle = '#5f86a3'; c.lineWidth = 1.2; for (const r of [134, 268, 402, 470]) { c.beginPath(); c.arc(512, 512, r, 0, 7); c.stroke(); } for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(512, 512); c.lineTo(512 + Math.cos(a) * 470, 512 + Math.sin(a) * 470); c.globalAlpha = 0.35; c.stroke(); c.globalAlpha = 1; }
      c.strokeStyle = '#d8b46a'; c.lineWidth = 2.2; for (let i = 0; i < lines.count; i += 2) { const a = map(lines.getX(i), lines.getY(i), lines.getZ(i)), b = map(lines.getX(i + 1), lines.getY(i + 1), lines.getZ(i + 1)); if (a && b) { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); } }
      c.fillStyle = '#f7f1df'; c.font = '15px "B612"'; for (const s of stars) { const p = map(s.dir.x, s.dir.y, s.dir.z); if (!p) continue; c.beginPath(); c.arc(p[0], p[1], Math.max(1.5, 7 - s.mag * 1.5), 0, 7); c.fill(); if (s.mag < 1.6) c.fillText(s.name, p[0] + 9, p[1] + 4); } });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 })); p.position.set(9.7, 1.55, SHED.z0 + 0.15); p.receiveShadow = true; this.group.add(p);
  }
  private props(k: Kit, m: Record<string, THREE.Material>) {
    const r = rng(12);
    // fire pit with the last of the coals, and two Adirondack chairs
    const fx = -6.2, fz = 6.6;
    for (let row = 0; row < 2; row++) for (let i = 0; i < 13; i++) { const a = (i + row * 0.5) / 13 * 6.283; k.add(m.mStone, rbox(0.3, 0.15, 0.2, 0.03, 2), fx + Math.cos(a) * 0.62, 0.08 + row * 0.15, fz + Math.sin(a) * 0.62, [r() * 0.06, -a + Math.PI / 2, r() * 0.06]); }
    for (let i = 0; i < 5; i++) k.add(m.mDark, cyl(0.045, 0.05, 0.6, 9), fx + (r() - 0.5) * 0.2, 0.13, fz + (r() - 0.5) * 0.2, [Math.PI / 2 - 0.2, i * 1.3, 0]);
    for (let i = 0; i < 40; i++) k.add(this.mEmber, new THREE.DodecahedronGeometry(0.012 + r() * 0.022), fx + (r() - 0.5) * 0.55, 0.06 + r() * 0.05, fz + (r() - 0.5) * 0.55, [r() * 3, r() * 3, 0]);
    this.colliders.push({ x0: fx - 0.8, x1: fx + 0.8, z0: fz - 0.8, z1: fz + 0.8, y1: 0.36 });
    const chair = (x: number, z: number, a: number) => { k.at(x, 0, z, [0, a, 0], () => {
      for (let i = 0; i < 5; i++) k.add(m.mGreen, rbox(0.1, 0.86 + 0.09 * Math.cos((i - 2) * 0.7), 0.018), (i - 2) * 0.112, 0.68, -0.3, [-0.36, 0, 0]);
      for (let i = 0; i < 6; i++) k.add(m.mGreen, rbox(0.56, 0.018, 0.085), 0, 0.27 + i * 0.022, -0.17 + i * 0.095, [-0.2, 0, 0]);
      for (const s of [-1, 1]) { k.add(m.mGreen, rbox(0.14, 0.02, 0.74), s * 0.36, 0.56, 0.02); k.add(m.mGreen, rbox(0.03, 0.56, 0.1), s * 0.3, 0.28, 0.3); k.add(m.mGreen, rbox(0.03, 0.09, 0.95), s * 0.27, 0.22, -0.1, [-0.32, 0, 0]); }
      k.add(m.mGreen, rbox(0.62, 0.08, 0.02), 0, 0.62, -0.31, [-0.36, 0, 0]); }); this.colliders.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, y1: 0.45 }); };
    chair(-7.7, 5.5, 0.95); chair(-5.0, 5.0, -0.6);
    // raised bed
    for (const s of [-1, 1]) { k.add(m.mDeck, metricUV(box(0.05, 0.35, 4), 1), -10.75 + s * 1.05, 0.17, -4.3); k.add(m.mDeck, metricUV(box(2.1, 0.35, 0.05), 1, true), -10.75, 0.17, -4.3 + s * 2); } k.add(m.mSoil, box(2.05, 0.05, 3.95), -10.75, 0.29, -4.3); this.colliders.push({ x0: -11.9, x1: -9.6, z0: -6.4, z1: -2.2, y1: 0.36 });
    // terracotta pots on the deck, grill beside them
    for (const [x, z, s] of [[-3.1, -6.8, 1], [1.1, -6.8, 0.9], [-5.6, -9.4, 1.2]] as const) { k.add(m.mTerr, turned([[0, 0], [0.11, 0], [0.16, 0.24], [0.18, 0.24], [0.18, 0.3], [0.155, 0.3], [0.15, 0.25], [0, 0.25]], 28), x, 0.36, z, [0, 0, 0], s); this.potted(k, x, 0.36 + 0.26 * s, z, s, r); }
    k.at(3.5, 0.36, -9.2, [0, -0.35, 0], () => {
      k.add(m.mDark, turned([[0, 0.62], [0.16, 0.65], [0.26, 0.76], [0.29, 0.88], [0.29, 0.9]], 36)); k.add(m.mDark, turned([[0.295, 0.9], [0.27, 1.02], [0.17, 1.12], [0.03, 1.16], [0, 1.16]], 36)); k.add(m.mDeck, rbox(0.14, 0.025, 0.03), 0, 1.2, 0);
      for (let i = 0; i < 3; i++) { const a = i * 2.094; k.add(m.mDark, cyl(0.012, 0.012, 0.72, 8), Math.cos(a) * 0.24, 0.33, Math.sin(a) * 0.24, [Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16]); } });
    // string-light posts
    for (const [x, z] of [[-3.4, 3.4], [4.9, 3.6]]) { k.add(m.mDeck, metricUV(rbox(0.09, 3.5, 0.09, 0.008), 0.8), x, 1.75, z); this.colliders.push({ x0: x - 0.12, x1: x + 0.12, z0: z - 0.12, z1: z + 0.12 }); }
  }
  private potted(k: Kit, x: number, y: number, z: number, s: number, r: () => number) {
    const m = new THREE.MeshLambertMaterial({ color: 0x3f5f2c, side: THREE.DoubleSide });
    for (let i = 0; i < 34; i++) { const a = r() * 6.28, l = (0.2 + r() * 0.25) * s, sh = new THREE.PlaneGeometry(0.03, l, 1, 4).translate(0, l / 2, 0), p = sh.attributes.position; for (let j = 0; j < p.count; j++) { const t = p.getY(j) / l; p.setXYZ(j, p.getX(j) * (1 - t * t), p.getY(j) * (1 - 0.35 * t), t * t * l * 0.7); } sh.computeVertexNormals(); k.add(m, sh, x, y, z, [0, a, 0]); }
  }
  private horizon() {
    // a painted tree line, then low hills, both nearly black
    const line = canvasTex(4096, 256, (c) => { const r = rng(31); c.clearRect(0, 0, 4096, 256); c.fillStyle = '#fff';
      for (let i = 0; i < 520; i++) { const x = r() * 4096, big = r() < 0.4, h = (big ? 90 : 60) + r() * 90 * fbm(x / 4096, 0.5, 9, 1, 3, 4) * 1.6, w = big ? 20 + r() * 14 : 34 + r() * 40;
        for (const o of [-4096, 0, 4096]) { if (big) { for (let j = 0; j < 9; j++) { const t = j / 9; c.beginPath(); c.moveTo(x + o, 256 - h); c.lineTo(x + o - w * (1 - t) * (0.8 + r() * 0.3), 256 - h * t * 0.92); c.lineTo(x + o + w * (1 - t) * (0.8 + r() * 0.3), 256 - h * t * 0.92); c.fill(); } } else for (let j = 0; j < 26; j++) { c.beginPath(); c.arc(x + o + (r() - 0.5) * w * 1.8, 256 - h * (0.35 + 0.55 * r()), 5 + r() * 12, 0, 7); c.fill(); c.fillRect(x + o - w * 0.6, 256 - h * 0.5, w * 1.2, h); } } } }, false);
    line.wrapS = THREE.RepeatWrapping; line.repeat.set(2, 1);
    const ring = (rad: number, h: number, y: number, col: number, off: number) => { const t = line.clone(); t.offset.x = off; const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 96, 1, true), new THREE.MeshBasicMaterial({ color: col, alphaMap: t, alphaTest: 0.5, side: THREE.BackSide })); m.position.y = y + h / 2; this.group.add(m); };
    ring(75, 8, -0.8, 0x020304, 0); ring(130, 11, -1, 0x04060a, 0.37);
    const hills = new THREE.PlaneGeometry(1, 1, 240, 1), p = hills.attributes.position;
    for (let i = 0; i <= 240; i++) { const a = i / 240, an = a * 6.2832, H = 26 + 70 * fbm(a, 0.3, 7, 1, 5, 3) * (0.55 + 0.45 * Math.cos(an + 2.2)); p.setXYZ(i, Math.cos(an) * 900, H, Math.sin(an) * 900); p.setXYZ(i + 241, Math.cos(an) * 900, -20, Math.sin(an) * 900); }
    const hm = new THREE.Mesh(hills, new THREE.MeshBasicMaterial({ color: 0x060910, side: THREE.DoubleSide })); hm.frustumCulled = false; this.group.add(hm);
    const fld = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x10140c })); fld.position.y = -0.06; this.group.add(fld);
    // radio mast: a steady, never-moving light to line a finder up on
    const k = new Kit(), dk = new THREE.MeshBasicMaterial({ color: 0x07080a }), M = this.mast; k.add(dk, cyl(0.5, 1.1, M.y - 1.5, 4), M.x, M.y / 2 - 1, M.z); for (const y of [1, 0.66, 0.33]) k.add(this.mMast, new THREE.SphereGeometry(y === 1 ? 0.75 : 0.5, 12, 8), M.x, M.y * y, M.z);
    // neighbours
    const mw = new THREE.MeshLambertMaterial({ color: 0x2a2d31 }), mr = new THREE.MeshLambertMaterial({ color: 0x14151a }); this.mNeighbour = new THREE.MeshBasicMaterial({ color: 0xffb765 });
    for (const [x, z, w, a] of [[27, -7, 11, 1.5], [-29, 3, 12, 1.65], [24, 27, 10, 0.7], [-22, 31, 11, -0.5]] as const) k.at(x, 0, z, [0, a, 0], () => { k.add(mw, box(w, 3, 7), 0, 1.5, 0); for (const s of [-1, 1]) k.add(mr, box(w + 0.8, 0.12, 4.4), 0, 3.95, s * 1.85, [s * 0.5, 0, 0]); for (const q of [-0.3, 0.12]) k.add(this.mNeighbour, box(1.1, 0.95, 0.04), q * w, 1.75, a > 1.6 ? 3.52 : a > 0.6 ? -3.52 : -3.52); });
    // the neighbour's motion-sensor floodlight
    k.add(dk, cyl(0.06, 0.08, 4.4, 8), 13.6, 2.2, -5.2); k.add(this.mFlood, box(0.1, 0.16, 0.26), 13.5, 4.35, -5.2);
    const o = k.build(false); o.traverse((c) => { c.receiveShadow = false; }); this.group.add(o);
  }
  private lights(dark: THREE.Material) {
    const s = (this.moon.shadow); s.mapSize.set(4096, 4096); s.camera.left = s.camera.bottom = -23; s.camera.right = s.camera.top = 23; s.radius = 2.5; s.camera.near = 1; s.camera.far = 90; s.bias = -0.0004; s.normalBias = 0.03; this.moon.castShadow = true;
    this.group.add(this.hemi, this.moon, this.moon.target);
    this.room = new THREE.SpotLight(0xffc182, 0, 16, 0.85, 0.8, 1.2); this.room.position.set(-1, 2.2, -9.97); this.room.target.position.set(-1, 0, -4); this.group.add(this.room, this.room.target); this.spill = new THREE.SpotLight(0xffd2a0, 0, 12, 0.7, 0.8, 1.3); this.spill.position.set(2.9, 2.25, -9.97); this.spill.target.position.set(3.2, 0, -5); this.group.add(this.spill, this.spill.target);
    // festoon lights sagging from the eaves out to the posts
    const A: [number, number, number][] = [[-5.6, 3.15, -9.5], [-3.4, 3.44, 3.4], [4.9, 3.44, 3.6], [4.9, 3.15, -9.5]], k = new Kit(), pts: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) { const a = new THREE.Vector3(...A[i]), b = new THREE.Vector3(...A[i + 1]), n = Math.round(a.distanceTo(b) / 0.75), c: [number, number, number][] = [];
      for (let j = 0; j <= n * 2; j++) { const t = j / (n * 2), p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * t) * 0.34; c.push([p.x, p.y, p.z]); if (j % 2) pts.push(p); } k.add(dark, tube(c, 0.005, n * 4, 5)); }
    for (const p of pts) { k.add(dark, cyl(0.013, 0.016, 0.045, 10), p.x, p.y - 0.022, p.z); k.add(this.mBulb, turned([[0, -0.066], [0.018, -0.056], [0.024, -0.036], [0.012, 0]], 12), p.x, p.y - 0.043, p.z); }
    this.group.add(k.build(false));
    for (const p of [[-4.5, 2.95, -3], [1, 3.05, 3.5], [4.9, 2.95, -4.4]]) { const l = new THREE.PointLight(0xffc084, 0, 17, 1.6); this.shadowed(l, 512); l.position.set(p[0], p[1], p[2]); this.strings.push(l); this.group.add(l); }
    const mx = (SHED.x0 + SHED.x1) / 2, mz = (SHED.z0 + SHED.z1) / 2; this.lamp.position.set(mx, SHED.h - 0.1, mz); this.lamp.target.position.set(mx + 0.25, 0, mz); this.lamp.angle = 1.36; this.lamp.distance = 9; this.lamp.penumbra = 0.6; this.lamp.decay = 1.3; this.lamp.castShadow = true; this.lamp.shadow.mapSize.set(2048, 2048); this.lamp.shadow.bias = -0.0008; this.lamp.shadow.normalBias = 0.015; this.lamp.shadow.camera.near = 0.15;
    this.lampFill.position.set(mx + 0.4, 1.5, mz); this.lampFill.distance = 3.1; this.group.add(this.lamp, this.lamp.target, this.lampFill);
    this.flood.position.set(13.4, 4.35, -5.2); this.flood.target.position.set(0, 0, 1.5); this.group.add(this.flood, this.flood.target);
  }
  /** Lamps that never move only need their shadows redrawn when something near them does. */
  private still: THREE.PointLight[] = []; private nextLamp = 0;
  private shadowed(l: THREE.PointLight, size: number) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.002; l.shadow.normalBias = 0.03; l.shadow.camera.near = 0.32; l.shadow.camera.far = 18; l.shadow.radius = 2; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; this.still.push(l); }
  /** Redraws one lamp's shadows. Call every few frames while things move, and once per lamp after they stop. */
  touchShadows(all = false) { if (all) for (const l of this.still) l.shadow.needsUpdate = true; else this.still[this.nextLamp++ % this.still.length].shadow.needsUpdate = true; }
  /** Where the air should glow, brightest first. */
  glows(outside: number) { const L = this.now, o: { p: THREE.Vector3; c: THREE.Vector3 }[] = [], k = 0.04 + 0.18 * outside, add = (p: THREE.Vector3, r: number, g: number, b: number, s: number) => { if (s > 0.0002) o.push({ p, c: new THREE.Vector3(r, g, b).multiplyScalar(s * k) }); }; for (const l of this.porch) add(l.position, 1, 0.68, 0.38, 0.011 * L.porch); for (const l of this.strings) add(l.position, 1, 0.66, 0.34, 0.006 * L.strings); add(this.lamp.position, 1, L.red > L.lamp ? 0.04 : 0.84, L.red > L.lamp ? 0.01 : 0.66, 0.004 * Math.max(L.lamp, L.red)); add(this.flood.position, 0.9, 0.95, 1, 0.05 * L.flood); return o; }
  /** 0..1: how much stray light reaches the pad. */
  get stray() { let s = this.now.lamp * 0.2 + this.now.flood; for (const id of Object.keys(LIGHTS) as LightId[]) s += this.now[id] * LIGHTS[id].stray * this.through(id); return Math.min(1, s); }
  /** How much of a room's light still gets out past its blind or curtains. The living room also has the glass back door. */
  through(id: string) { const c = this.house.cover; return id === 'kitchen' ? 1 - 0.95 * c.kitchen : id === 'living' ? 1 - 0.5 * c.living : id === 'bed' ? 1 - 0.95 * c.bed : id === 'den' ? 1 - 0.95 * c.den : 1; }
  /** Everything still switched on that spoils the dark, by name. */
  get litNames() { const o = (Object.keys(LIGHTS) as LightId[]).filter((id) => this.on[id]).map((id) => LIGHTS[id].name); if (this.shed === 2) o.push('white light in the shed'); return o; }
  setLights(on: Partial<Record<LightId, 0 | 1>>) { for (const id of Object.keys(LIGHTS) as LightId[]) this.on[id] = on[id] ?? 0; }

  update(dt: number, time: number, moonDir: THREE.Vector3, moonlight: number, night: NightLight) {
    wind.value = time;
    const L = this.now, e = 1 - Math.exp(-dt * 9); for (const id of Object.keys(LIGHTS) as LightId[]) L[id] += (this.on[id] - L[id]) * e; this.house.update(dt, L); L.lamp += ((this.shed === 2 ? 1 : 0) - L.lamp) * e; L.red += ((this.shed === 1 ? 1 : 0) - L.red) * e; L.flood += (this.on.flood - L.flood) * (1 - Math.exp(-dt * 25));
    this.moon.position.copy(moonDir).multiplyScalar(40); this.moon.intensity = moonlight * 1.9; { const L = seen(night.total); this.hemi.intensity = 0.24 * Math.min(L / EYE.base, 1.9) + 3 * L; } { const t = night.twilight / night.total, w = night.town / night.total; this.hemi.color.setRGB(0.36 + 0.3 * w, 0.5 + 0.06 * w - 0.02 * t, 0.86 - 0.32 * w + 0.1 * t); }
    for (const l of this.porch) l.intensity = 15 * L.porch; this.room.intensity = 20 * L.living * this.through('living'); this.spill.intensity = 13 * L.kitchen * this.through('kitchen'); for (const l of this.strings) l.intensity = 13 * L.strings;
    this.lamp.color.setRGB(1, lerp(0.86, 0.045, L.red / (L.red + L.lamp + 1e-4)), lerp(0.7, 0.012, L.red / (L.red + L.lamp + 1e-4))); this.lampFill.color.copy(this.lamp.color); this.lamp.intensity = 15 * L.lamp + 13 * L.red; this.lampFill.intensity = light.uYardOn.value ? 0 : 3 * L.lamp + 4.5 * L.red; { const u = light.uYardLamp.value, put = (v: THREE.Vector3, l: THREE.Light, k: number) => v.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * k); put(u[0], this.strings[0], 1.5); put(u[1], this.porch[0], 1.4); put(u[2], this.lamp, 2.8); light.uYardMoon.value.set(0.55, 0.72, 1).multiplyScalar(this.moon.intensity * Math.max(0, moonDir.y) * 0.13); } this.flood.intensity = 260 * L.flood;
    this.mBulb.color.setRGB(9, 4.6, 1.7).multiplyScalar(0.003 + L.strings); this.mSconce.color.setRGB(10, 6, 2.6).multiplyScalar(0.003 + L.porch); this.mLamp.color.setRGB(9, 8, 6.4).multiplyScalar(0.004 + L.lamp); this.mStrip.color.setRGB(5.5, 0.16, 0.05).multiplyScalar(0.01 + L.red); this.mFlood.color.setRGB(30, 32, 36).multiplyScalar(0.001 + L.flood);
    const f = 0.75 + 0.25 * Math.sin(time * 2.1) * Math.sin(time * 1.3 + 1); this.mEmber.color.setRGB(1.6 * f, 0.32 * f, 0.05); this.mMast.color.setRGB(9, 0.8, 0.4); this.mNeighbour.color.setRGB(0.7, 0.42, 0.18);
  }
}
