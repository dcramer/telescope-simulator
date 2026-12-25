import * as THREE from 'three';
import { rng } from '../core/noise';

const N = 128, PUPIL = 32, SCREEN = 256; export const FRAMES = 64, TEXELS_PER_LD = N / PUPIL;
/** In-place Fourier transform of `n` numbers, `step` apart, starting at `at`. */
function fft(re: Float32Array, im: Float32Array, n: number, at: number, step: number, cos: Float32Array, sin: Float32Array) {
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const p = at + i * step, q = at + j * step; let t = re[p]; re[p] = re[q]; re[q] = t; t = im[p]; im[p] = im[q]; im[q] = t; } }
  for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, s = n / l; for (let i = 0; i < n; i += l) for (let k = 0; k < h; k++) { const c = cos[k * s], d = sin[k * s], p = at + (i + k) * step, q = p + h * step, x = re[q] * c - im[q] * d, y = re[q] * d + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
}
const wave = (n: number) => { const c = new Float32Array(n / 2), s = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = -Math.sin(2 * Math.PI * i / n); } return [c, s]; };

/**
 * What a star really looks like at high power. Light passes the opening of the telescope (its mirror in the middle, the thin arms that hold
 * it) and air of uneven warmth, and the two together make a pattern: rings in a small telescope, a boiling cluster of specks in a big one.
 * This works out 64 moments of that pattern, which play in a loop.
 */
export class Speckle {
  tex: THREE.DataTexture; private key = ''; private data = new Uint16Array(N * N * FRAMES);
  constructor() { this.tex = new THREE.DataTexture(this.data, N * 8, N * 8, THREE.RedFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; }
  /** @param d opening in mm @param obs share of it blocked by the middle mirror @param r0 how wide the patches of even air are, in mm */
  build(d: number, obs: number, vanes: boolean, r0: number) {
    const key = [d, obs, vanes, Math.round(r0 / 8)].join(); if (key === this.key) return; this.key = key;
    const r = rng(11), M = SCREEN, re = new Float32Array(M * M), im = new Float32Array(M * M), [C, S] = wave(M), [c, s] = wave(N), size = d * M / PUPIL, amp = 0.1516 * (size / (r0 * 2 ** 0.6)) ** (5 / 6), g = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());
    // two sheets of uneven air (Kolmogorov's law), one in each half of the numbers, blowing in opposite directions
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const k = Math.hypot(Math.min(x, M - x), Math.min(y, M - y)), a = k ? amp * k ** (-11 / 6) * (k < 6 ? 0.55 : 1) : 0; re[y * M + x] = a * g(); im[y * M + x] = a * g(); }
    for (let y = 0; y < M; y++) fft(re, im, M, y * M, 1, C, S); for (let x = 0; x < M; x++) fft(re, im, M, x, M, C, S);
    const a = new Float32Array(N * N), b = new Float32Array(N * N), out = new Float32Array(N * N * FRAMES), mean = new Float32Array(N * N), h = PUPIL / 2;
    for (let f = 0; f < FRAMES; f++) {
      a.fill(0); b.fill(0); const t = f / FRAMES * Math.PI * 2, ox = Math.round(128 + 44 * Math.cos(t)), oy = Math.round(128 + 44 * Math.sin(t)), px = Math.round(128 + 44 * Math.sin(t)), py = Math.round(128 + 44 * Math.cos(t));
      for (let y = 0; y < PUPIL; y++) for (let x = 0; x < PUPIL; x++) { const u = (x - h + 0.5) / h, v = (y - h + 0.5) / h, q = Math.hypot(u, v); if (q > 1 || q < obs || (vanes && (Math.abs(u) < 0.04 || Math.abs(v) < 0.04))) continue; const p = re[((y + oy) % M) * M + (x + ox) % M] + im[((y + py) % M) * M + (x + px) % M]; a[y * N + x] = Math.cos(p); b[y * N + x] = Math.sin(p); }
      for (let y = 0; y < PUPIL; y++) fft(a, b, N, y * N, 1, c, s); for (let x = 0; x < N; x++) fft(a, b, N, x, N, c, s);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, j = ((y + N / 2) % N) * N + (x + N / 2) % N, I = a[i] * a[i] + b[i] * b[i]; out[f * N * N + j] = I; mean[j] += I / FRAMES; }
    }
    let peak = 0; for (const v of mean) peak = Math.max(peak, v);
    for (let f = 0; f < FRAMES; f++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const e = Math.hypot(x - 64, y - 64) / 64, w = Math.max(0, 1 - e * e), row = (f >> 3) * N + y, col = (f & 7) * N + x; this.data[row * N * 8 + col] = THREE.DataUtils.toHalfFloat(Math.min(6e4, out[f * N * N + y * N + x] / peak * w)); }
    this.tex.needsUpdate = true;
  }
}
