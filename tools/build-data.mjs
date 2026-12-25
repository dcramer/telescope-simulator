// Turns the public source catalogues into the compact files the game loads.
// Usage: node tools/build-data.mjs <dir with hyg/ cel/ moonfull/ mw/>   (see CREDITS.md for where they come from)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('pass the source directory');
const out = 'public/data';
mkdirSync(out, { recursive: true });
const tmp = tmpdir();

// ---- stars: HYG v4.1, sorted brightest first -------------------------------------------------
const rows = readFileSync(join(src, 'hyg/hyg41.csv'), 'utf8').split('\n');
const split = (l) => { const r = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { r.push(c); c = ''; } else c += ch; } r.push(c); return r; };
const head = split(rows[0]);
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const stars = [];
for (const l of rows.slice(1)) {
  if (!l) continue;
  const r = split(l);
  const mag = +r[col.mag];
  if (r[col.proper] === 'Sol' || !isFinite(mag)) continue;
  stars.push({ ra: +r[col.ra] * 15, dec: +r[col.dec], mag, ci: r[col.ci] === '' ? 0.6 : +r[col.ci], name: r[col.proper] });
}
stars.sort((a, b) => a.mag - b.mag);
const N = stars.length;
const pos = new Float32Array(N * 3), mc = new Int16Array(N * 2);
stars.forEach((s, i) => {
  const a = s.ra * Math.PI / 180, d = s.dec * Math.PI / 180;
  pos.set([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)], i * 3);
  mc.set([Math.round(s.mag * 1000), Math.round(Math.max(-0.4, Math.min(3, s.ci)) * 1000)], i * 2);
});
writeFileSync(join(out, 'stars.bin'), Buffer.concat([Buffer.from(pos.buffer), Buffer.from(mc.buffer)]));
const names = stars.map((s, i) => [s.name, +s.ra.toFixed(4), +s.dec.toFixed(4), s.mag, i]).filter((s) => s[0] && s[3] < 4.2);
writeFileSync(join(out, 'names.json'), JSON.stringify(names));
console.log(N, 'stars', names.length, 'named');

// ---- constellation figures and Messier positions: d3-celestial --------------------------------
const lines = JSON.parse(readFileSync(join(src, 'cel/constellations.lines.json'), 'utf8')).features;
const cons = JSON.parse(readFileSync(join(src, 'cel/constellations.json'), 'utf8')).features;
const label = Object.fromEntries(cons.map((c) => [c.id, [c.properties.la || c.properties.name, c.geometry.coordinates]]));
writeFileSync(join(out, 'constellations.json'), JSON.stringify(lines.map((f) => ({ id: f.id, name: label[f.id]?.[0], at: label[f.id]?.[1], lines: f.geometry.coordinates }))));
const messier = JSON.parse(readFileSync(join(src, 'cel/messier.json'), 'utf8')).features;
mkdirSync('src/data', { recursive: true });
writeFileSync('src/data/messier.json', JSON.stringify(Object.fromEntries(messier.map((m) => [m.id, [+(((m.geometry.coordinates[0] + 360) % 360).toFixed(4)), m.geometry.coordinates[1], m.properties.mag]]))));

// ---- Moon: LRO colour + LOLA elevation (near side only, longitudes -100..100) ------------------
const im = (...a) => execFileSync('convert', a, { maxBuffer: 1 << 30 });
im(join(src, 'moonfull/color8k.tif'), '-crop', '4552x4096+1820+0', '+repage', '-quality', '82', join(out, 'moon-color.webp'));
const W = 3200, H = 2880;
const raw = im(join(src, 'moonfull/ldem16.tif'), '-crop', `${W}x${H}+1280+0`, '+repage', '-depth', '16', '-endian', 'LSB', 'gray:-');
const h = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + W * H * 2));
// source units are half-metres; a texel is 360/5760 degrees of a 1737.4 km sphere
const texel = (360 / 5760) * Math.PI / 180 * 1737400;
const sx = Buffer.alloc(W * H), sy = Buffer.alloc(W * H);
const enc = (s) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * Math.sign(s) * Math.sqrt(Math.min(1, Math.abs(s) / 0.8)))));
for (let y = 0; y < H; y++) {
  const c = Math.max(0.05, Math.cos((0.5 - (y + 0.5) / H) * Math.PI));
  for (let x = 0; x < W; x++) {
    const gx = (h[y * W + Math.min(W - 1, x + 1)] - h[y * W + Math.max(0, x - 1)]) * 0.5 / (2 * texel * c);
    const gy = (h[Math.max(0, y - 1) * W + x] - h[Math.min(H - 1, y + 1) * W + x]) * 0.5 / (2 * texel);
    sx[y * W + x] = enc(gx); sy[y * W + x] = enc(gy);
  }
}
for (const [n, b] of [['x', sx], ['y', sy]]) {
  writeFileSync(join(tmp, `s${n}.gray`), b);
  im('-size', `${W}x${H}`, '-depth', '8', `gray:${join(tmp, `s${n}.gray`)}`, '-quality', '84', join(out, `moon-slope-${n}.webp`));
}

// ---- Milky Way: NASA Deep Star Maps 2020, plate carree in J2000 -------------------------------
im(join(src, 'mw/mw.exr'), '-resize', '2048x1024', '-colorspace', 'sRGB', '-auto-level', '-quality', '88', join(out, 'milkyway.webp'));
