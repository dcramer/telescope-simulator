export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise that repeats every `px` by `py` cells, so textures tile. */
export function tnoise(x: number, y: number, px: number, py = px, s = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const u = fade(x - x0), v = fade(y - y0);
  const a = hash2(mod(x0, px), mod(y0, py), s), b = hash2(mod(x0 + 1, px), mod(y0, py), s);
  const c = hash2(mod(x0, px), mod(y0 + 1, py), s), d = hash2(mod(x0 + 1, px), mod(y0 + 1, py), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Tileable fractal noise over u,v in 0..1, returning 0..1. */
export function fbm(u: number, v: number, fx: number, fy = fx, oct = 4, s = 0) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * tnoise(u * fx, v * fy, fx, fy, s + i * 17);
    tot += amp; amp *= 0.5; fx *= 2; fy *= 2;
  }
  return sum / tot;
}

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const DEG = Math.PI / 180;
