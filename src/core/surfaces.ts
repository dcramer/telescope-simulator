import * as THREE from 'three';
import { clamp, fbm, hash2, lerp, smooth, tnoise } from './noise';

type RGB = [number, number, number];
interface Spec {
  size?: number;
  h: (u: number, v: number) => number;
  c: (u: number, v: number, h: number) => RGB;
  r: (u: number, v: number, h: number) => number;
  bump?: number;
}
export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

let aniso = 8;
export const setAnisotropy = (n: number) => { aniso = n; };

const waiting: Promise<unknown>[] = [];
/** Settles once every picture asked for so far has arrived. */
export const picturesReady = () => Promise.all(waiting);
/** One picture file from public/, repeating. */
export function picture(file: string, srgb = true, rep = 1) {
  const t = new THREE.Texture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  waiting.push(new THREE.ImageLoader().loadAsync(import.meta.env.BASE_URL + file).then((i) => { t.image = i; t.needsUpdate = true; }, () => 0)); return t;
}
/** A scanned material. `rep` is how many times it repeats across one tile of the shape's own mapping. */
export const scanned = (name: string, rep = 1): Surface => ({ map: picture(`data/surf/${name}.webp`, true, rep), normalMap: picture(`data/surf/${name}-n.webp`, false, rep), roughnessMap: picture(`data/surf/${name}-r.webp`, false, rep) });

function tex(data: Uint8Array, size: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Bakes a height, colour and roughness function into a tileable PBR texture set. */
export function surface(s: Spec): Surface {
  const n = s.size ?? 512, H = new Float32Array(n * n);
  const col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4), rou = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = s.h(x / n, y / n);
  const k = (s.bump ?? 1) * n / 64;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, j = i * 4, u = x / n, v = y / n, h = H[i];
    const dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * k;
    const dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1);
    nor[j] = 127.5 - dx * l * 127.5; nor[j + 1] = 127.5 - dy * l * 127.5; nor[j + 2] = 127.5 + l * 127.5; nor[j + 3] = 255;
    const c = s.c(u, v, h);
    col[j] = clamp(c[0]) * 255; col[j + 1] = clamp(c[1]) * 255; col[j + 2] = clamp(c[2]) * 255; col[j + 3] = 255;
    const r = clamp(s.r(u, v, h)) * 255;
    rou[j] = rou[j + 1] = rou[j + 2] = r; rou[j + 3] = 255;
  }
  return { map: tex(col, n, true), normalMap: tex(nor, n, false), roughnessMap: tex(rou, n, false) };
}

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

export const recipes = {
  lawn: () => surface({
    size: 512, bump: 0.5,
    h: (u, v) => fbm(u, v, 24, 24, 4, 3),
    c: (u, v, h) => scale(mix([0.265, 0.375, 0.19], [0.32, 0.41, 0.215], fbm(u, v, 40, 40, 4, 9)), 0.75 + h * 0.4),
    r: () => 0.95,
  }),
  pavers: () => {
    const N = 4;
    const cell = (u: number, v: number) => {
      const row = Math.floor(v * N), x = u * N + (row % 2) * 0.5, cx = Math.floor(x) % N;
      const fx = x - Math.floor(x), fy = v * N - row;
      const wob = (fbm(u, v, 40, 40, 2, 5) - 0.5) * 0.02;
      return { id: hash2(cx, row, 7), e: Math.min(fx, 1 - fx, fy, 1 - fy) + wob };
    };
    return surface({
      size: 1536, bump: 0.42,
      h: (u, v) => { const c = cell(u, v), pit = fbm(u, v, 180, 180, 2, 12); return smooth(0.008, 0.03, c.e) * (0.78 + c.id * 0.14) + fbm(u, v, 90, 90, 3, 2) * 0.1 + fbm(u, v, 14, 14, 3, 6) * 0.06 - (pit > 0.72 ? 0.12 : 0); },
      c: (u, v) => {
        const c = cell(u, v), g = fbm(u, v, 26, 26, 5, 4), f = fbm(u, v, 220, 220, 2, 7), stain = smooth(0.55, 0.8, fbm(u, v, 5, 5, 4, 14));
        const stone = scale(mix(mix([0.42, 0.39, 0.35], [0.33, 0.335, 0.35], c.id), [0.39, 0.34, 0.29], smooth(0.75, 0.95, hash2(Math.floor(c.id * 997), 3))), (0.8 + g * 0.22 + f * 0.2) * (1 - 0.22 * stain) * lerp(0.8, 1, smooth(0.02, 0.09, c.e)));
        return mix(mix([0.055, 0.07, 0.03], [0.12, 0.1, 0.075], f), stone, smooth(0.006, 0.022, c.e));
      },
      r: (u, v) => { const c = cell(u, v); return lerp(0.98, 0.62 + fbm(u, v, 60, 60, 3, 8) * 0.3, smooth(0.006, 0.03, c.e)); },
    });
  },
  /** Planks run along v; `n` of them across the tile. */
  planks: (n: number, a: RGB, b: RGB, gap = 0.03) => {
    const grain = (u: number, v: number) => { const p = Math.floor(u * n); return fbm(u + p * 0.37, v + hash2(p, 1) , n * 14, 3, 4, 11 + p); };
    return surface({
      size: 1024, bump: 0.32,
      h: (u, v) => { const f = u * n - Math.floor(u * n); return smooth(0, gap, Math.min(f, 1 - f)) * 0.8 + grain(u, v) * 0.25; },
      c: (u, v) => {
        const p = Math.floor(u * n), f = u * n - p, g = grain(u, v);
        const c = scale(mix(a, b, clamp(g * 1.3 - 0.15)), 0.78 + hash2(p, 3) * 0.4);
        return scale(c, lerp(0.18, 1, smooth(0, gap * 0.9, Math.min(f, 1 - f))));
      },
      r: (u, v) => 0.62 + grain(u, v) * 0.35,
    });
  },
  siding: () => surface({
    size: 1024, bump: 0.45,
    h: (u, v) => { const f = v * 6 - Math.floor(v * 6); return (1 - f) * 0.5 + fbm(u, v, 10, 220, 3, 2) * 0.05 - (f > 0.96 ? 0.25 : 0); },
    c: (u, v) => { const f = v * 6 - Math.floor(v * 6), g = fbm(u, v, 9, 200, 4, 5), d = fbm(u, v, 5, 3, 4, 8); return scale([0.44, 0.5, 0.53], (0.8 + g * 0.16 + d * 0.2) * lerp(1, 0.45, smooth(0.9, 0.98, f))); },
    r: () => 0.7,
  }),
  shingles: () => {
    const cell = (u: number, v: number) => { const R = 12, C = 8, row = Math.floor(v * R), x = u * C + hash2(row, 4) * 1, c = Math.floor(x) % C; return { id: hash2(c, row, 3), fx: x - Math.floor(x), fy: v * R - row }; };
    return surface({
      size: 512, bump: 0.7,
      h: (u, v) => { const c = cell(u, v); return (1 - c.fy) * 0.4 + (Math.min(c.fx, 1 - c.fx) < 0.03 ? -0.2 : 0) + c.id * 0.1 + fbm(u, v, 80, 80, 2, 1) * 0.15; },
      c: (u, v) => { const c = cell(u, v); return scale([0.2, 0.19, 0.2], (0.6 + c.id * 0.7) * (0.8 + tnoise(u * 160, v * 160, 160) * 0.4) * (c.fy > 0.93 ? 0.5 : 1)); },
      r: () => 0.92,
    });
  },
  bark: () => surface({
    size: 512, bump: 1.1,
    h: (u, v) => { const n = fbm(u, v, 14, 4, 5, 3); return Math.abs(n - 0.5) * 2.4; },
    c: (u, v, h) => mix([0.09, 0.07, 0.055], [0.27, 0.22, 0.18], clamp(h * 1.2) * (0.6 + 0.4 * fbm(u, v, 30, 30, 2, 5))),
    r: () => 0.95,
  }),
  concrete: () => surface({
    size: 512, bump: 0.2,
    h: (u, v) => fbm(u, v, 32, 32, 5, 1),
    c: (u, v) => scale([0.45, 0.44, 0.42], 0.7 + fbm(u, v, 6, 6, 5, 2) * 0.5),
    r: () => 0.88,
  }),
  /** Fine orange-peel of powder coat: colour is left white so materials can tint it. */
  powder: () => surface({ size: 256, bump: 0.1, h: (u, v) => fbm(u, v, 64, 64, 2, 1), c: () => [1, 1, 1], r: (u, v) => 0.85 + fbm(u, v, 32, 32, 2, 4) * 0.3 }),
  brushed: () => surface({ size: 512, bump: 0.05, h: (u, v) => fbm(u, v, 4, 256, 2, 1), c: (u, v) => scale([1, 1, 1], 0.86 + 0.14 * fbm(u, v, 3, 200, 2, 6)), r: (u, v) => 0.7 + fbm(u, v, 4, 200, 2, 3) * 0.6 }),
  /** Glazed square tiles, `n` across, with sunken grout. */
  tiles: (n: number, a: RGB, b: RGB) => surface({
    size: 512, bump: 0.35,
    h: (u, v) => { const x = u * n % 1, y = v * n % 1; return smooth(0, 0.04, Math.min(x, 1 - x, y, 1 - y)); },
    c: (u, v, h) => scale(mix(a, b, hash2(Math.floor(u * n), Math.floor(v * n), 5)), lerp(0.55, 1, h)),
    r: (_u, _v, h) => lerp(0.9, 0.22, h),
  }),
  /** Plain weave for upholstery and curtains, white so materials can tint it. */
  weave: () => surface({
    size: 256, bump: 0.35,
    h: (u, v) => { const x = Math.sin(u * Math.PI * 64), y = Math.sin(v * Math.PI * 64); return 0.5 + 0.25 * (Math.abs(x) - Math.abs(y)) + fbm(u, v, 40, 40, 2, 3) * 0.3; },
    c: (u, v, h) => scale([1, 1, 1], 0.72 + h * 0.4), r: () => 0.95,
  }),
  foam: () => surface({ size: 256, bump: 0.5, h: (u, v) => fbm(u, v, 90, 90, 2, 1), c: (u, v) => scale([0.06, 0.06, 0.065], 0.7 + 0.6 * tnoise(u * 128, v * 128, 128)), r: () => 1 }),
};
