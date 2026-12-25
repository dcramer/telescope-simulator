// Cuts, cleans and packs the recordings in public/audio and writes docs/AUDIO_CREDITS.md.
// Usage: node tools/build-audio.mjs <cache dir>     Needs ffmpeg and unzip. Downloads what the cache is missing.
// Kenney's download links expire, so save the Impact Sounds zip from its page as <cache>/kenney-impact/pack.zip by hand.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'public/audio'), CACHE = resolve(process.argv[2] ?? '/tmp/telescope-audio');
const CC0 = 'CC0 1.0', SARDIN = 'Joseph Sardin, BigSoundBank';
const bsb = (id, slug, title) => ({ title, by: SARDIN, page: `https://bigsoundbank.com/${slug}-s${id}.html`, url: `https://bigsoundbank.com/UPLOAD/ogg/${id}.ogg`, licence: CC0 });
const oga = (slug, title, by, file) => ({ title, by, page: `https://opengameart.org/content/${slug}`, url: `https://opengameart.org/sites/default/files/${file}`, licence: CC0 });
const SRC = {
  floor: bsb('1515', 'steps-on-a-wooden-floor-1', 'Steps on a Wooden Floor #1'), deck: bsb('1845', 'walk-on-pontoon', 'Walk on Pontoon'), tile: bsb('0179', 'steps-slipper-on-tiling', 'Steps (slipper on tiling)'),
  concrete: bsb('1318', 'fast-steps-on-concrete', 'Fast Steps on Concrete'), stone: bsb('0606', 'step-shoe-on-stone-staircase', 'Step, Shoe on Stone Staircase'), grass: bsb('0854', 'steps-in-the-short-grass', 'Steps in the short grass'), slipper: bsb('0373', 'feet-slipper-on-floor', 'Feet (slipper on floor)'),
  door: bsb('0377', 'opening-and-closing-light-door', 'Opening and Closing Light Door'), creak: bsb('0616', 'creaking-metallic-door', 'Creaking metallic door'), bar3: bsb('1773', 'falling-sheet-steel-bar-3', 'Falling sheet steel bar #3'), bar4: bsb('1774', 'falling-sheet-steel-bar-4', 'Falling sheet steel bar #4'),
  bigswitch: bsb('3061', 'industrial-switch-1', 'Industrial switch #1'), wind1: bsb('2817', 'instamatic-winder-1', 'Instamatic, winder #1'), wind2: bsb('2818', 'instamatic-winder-2', 'Instamatic, winder #2'), pencil: bsb('3233', 'pencil-2', 'Pencil #2'), sign: bsb('3236', 'pencil-signature-1', 'Pencil, signature #1'),
  meadow: bsb('1880', 'campaign-at-night-4', 'Campaign at Night #4'), trees: bsb('0904', 'forest-wind-in-the-trees', 'Wind in the Trees'), gusts: bsb('1051', 'wind-and-tree-squeaks', 'Wind and tree squeaks'), fridge: bsb('1157', 'fridge', 'Fridge'), neon: bsb('2118', 'neon-or-transformer-1', 'Neon or transformer #1'), house: bsb('2458', 'sound-atmosphere-in-a-house', 'Sound Atmosphere in a House'),
  horn: bsb('2846', 'train-horn-2', 'Train Horn #2'), freight: bsb('3341', 'freight-train-crossing', 'Freight train crossing'), car: bsb('2995', 'car-passing-50km-h-11', 'Car passing 50km/h #11'), dogA: bsb('2352', 'old-dog-barking-1', 'Old dog barking #1'), dogB: bsb('0612', 'small-dog-barking', 'Small dog barking'),
  owl: { title: 'Great Horned Owl, XC450919 (cut, filtered and given distance)', by: 'Michael & Katie LaTour', page: 'https://commons.wikimedia.org/wiki/File:Bubo_virginianus_-_Great_Horned_Owl_XC450919.mp3', url: 'https://upload.wikimedia.org/wikipedia/commons/6/6f/Bubo_virginianus_-_Great_Horned_Owl_XC450919.mp3', licence: 'CC BY-SA 4.0' },
  sfx1: oga('100-cc0-sfx', '100 CC0 SFX', 'rubberduck', '100-CC0-SFX_0.zip'), sfx2: oga('100-cc0-sfx-2', '100 CC0 SFX #2', 'rubberduck', 'sfx_100_v2.zip'), metal: oga('100-cc0-metal-and-wood-sfx', '100 CC0 metal and wood SFX', 'rubberduck', '100-CC0-wood-metal-SFX.zip'),
  mech1: oga('mechanical-sounds', 'Mechanical Sounds: lightclunk1', 'BMacZero', 'lightclunk1.wav'), mech2: oga('mechanical-sounds', 'Mechanical Sounds: lightclunk2', 'BMacZero', 'lightclunk2.wav'), rattle: oga('mechanical-sounds', 'Mechanical Sounds: rattle1', 'BMacZero', 'rattle1.wav'), knob1: oga('mechanical-sounds', 'Mechanical Sounds: squeakyclick1', 'BMacZero', 'squeakyclick1.wav'), knob2: oga('mechanical-sounds', 'Mechanical Sounds: squeakyclick2', 'BMacZero', 'squeakyclick2.wav'),
  toggle: oga('light-switch-turn-on-and-off-sfx-0', 'Light Switch Turn On And Off SFX', 'FunnyDude', 'lightswitch_1.zip'), flips: oga('10-book-page-flips', '10 Book Page Flips', 'StarNinjas', 'book_flips_-_starninjas.zip'), home: oga('202-more-sound-effects', '202 More Sound Effects', 'OwlishMedia', 'MoreSounds.zip'), rpg: oga('50-rpg-sound-effects', '50 RPG sound effects', 'Kenney', 'RPGsounds_Kenney.zip'),
  kenney: { title: 'Impact Sounds', by: 'Kenney', page: 'https://kenney.nl/assets/impact-sounds', licence: CC0, dir: 'kenney-impact' },
};
const used = new Set(), index = {};
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.isFile() ? [join(d, e.name)] : []);
/** The path of a recording, or of one file inside a pack: 'metal/tools_01'. */
function file(ref) {
  const [k, name] = ref.split('/'), s = SRC[k], dir = join(CACHE, s.dir ?? k); used.add(k); mkdirSync(dir, { recursive: true });
  const got = s.url ? join(dir, basename(new URL(s.url).pathname)) : join(dir, 'pack.zip');
  if (!existsSync(got)) { if (!s.url) throw new Error(`Save the zip from ${s.page} as ${got}`); console.log('get', s.url); execFileSync('curl', ['-sfL', '-A', 'Mozilla/5.0', '-o', got, s.url]); }
  if (!got.endsWith('.zip')) return got;
  if (!existsSync(join(dir, 'x'))) execFileSync('unzip', ['-qo', got, '-d', join(dir, 'x')]);
  index[k] ??= walk(join(dir, 'x')); const hit = index[k].find((f) => basename(f).replace(/\.\w+$/, '') === name); if (!hit) throw new Error(`No ${ref}`); return hit;
}

const R = 48000, db = (v) => 10 ** (v / 20);
/** A cut from a recording. at/len in seconds, af = extra ffmpeg filters, g = gain in dB when mixed, t = where it goes in the mix, in/out = fades. */
function cut(ref, { at = 0, len, af = '', ch = 1 } = {}) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', 'file:' + file(ref), '-af', ['aresample=' + R, af].filter(Boolean).join(','), '-ac', String(ch), '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))), a = Math.round(at * R) * ch; return all.slice(a, len ? a + Math.round(len * R) * ch : undefined);
}
const fade = (x, i = 0.002, o = 0.03) => { const n = Math.min(x.length, Math.round(i * R)), m = Math.min(x.length, Math.round(o * R)); for (let k = 0; k < n; k++) x[k] *= k / n; for (let k = 0; k < m; k++) x[x.length - 1 - k] *= (k / m) ** 1.5; return x; };
/** Drops silence at both ends, so every sound starts at once. */
function trim(x, head = 0.05, tail = 0.004) { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); let a = 0, b = x.length - 1; while (a < b && Math.abs(x[a]) < p * head) a++; while (b > a && Math.abs(x[b]) < p * tail) b--; return x.slice(Math.max(0, a - 48), Math.min(x.length, b + 480)); }
const mix = (parts) => { const n = Math.max(...parts.map(([x, , t = 0]) => x.length + Math.round(t * R))), y = new Float32Array(n); for (const [x, g = 0, t = 0] of parts) { const o = Math.round(t * R), k = db(g); for (let i = 0; i < x.length; i++) y[i + o] += x[i] * k; } return y; };
/** Matches the loudest 50 ms to a level, without letting the peak past -1.5 dB. */
function level(x, target = -15) { const w = 2400; let s = 0, m = 0, p = 0; for (let i = 0; i < x.length; i++) { s += x[i] ** 2 - (i >= w ? x[i - w] ** 2 : 0); m = Math.max(m, s / w); p = Math.max(p, Math.abs(x[i])); } const g = Math.min(db(target) / Math.sqrt(m || 1), db(-1.5) / (p || 1)); return x.map((v) => v * g); }
const one = (ref, o = {}) => level(fade(trim(cut(ref, o), o.head), 0.001, o.out ?? 0.03), o.db ?? -15);
/** Single steps out of a walk: a little before each heel strike, faded out before the next. */
const steps = (ref, times, len, af) => times.map((t) => level(fade(cut(ref, { at: t - 0.03, len, af }), 0.012, len * 0.45)));
/** Air and distance: fewer highs and a long soft echo off trees and houses. */
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function far(x, wet = 0.5, secs = 1.6) {
  const taps = Array.from({ length: 260 }, () => { const t = 0.03 + ((rnd() + 1) / 2) ** 1.4 * secs; return [Math.round(t * R), rnd() * Math.exp(-3.2 * t / secs)]; }), n = Math.sqrt(taps.reduce((s, [, g]) => s + g * g, 0)), y = new Float32Array(x.length + Math.round(secs * R) + 4800); y.set(x);
  for (const [d, g] of taps) { const k = g / n * wet; for (let i = 0; i < x.length; i++) y[i + d] += x[i] * k; } return fade(y, 0.01, 0.4);
}

// One-shots. Several of each, so nothing repeats twice running.
const HP = 'highpass=f=60', range = (p, a, b, pad = 2) => Array.from({ length: b - a + 1 }, (_, i) => p + String(a + i).padStart(pad, '0'));
const FX = {
  'step-grass': steps('grass', [2.31, 4.16, 5.96, 8.58, 9.63, 11.51, 13.33, 18.66], 0.5, 'highpass=f=90'),
  'step-stone': steps('stone', [1.54, 2.31, 3.08, 8.3, 9.11, 10.72, 12.86, 16.7], 0.36, HP),
  'step-concrete': steps('concrete', [2.56, 3.17, 4.99, 5.63, 6.23, 8.67, 9.24, 12.78], 0.42, HP),
  'step-wood': steps('floor', [2.98, 4.9, 5.77, 8.65, 11.62, 14.18, 16.0, 20.61], 0.5, HP),
  'step-deck': steps('deck', [0.35, 0.99, 1.6, 2.23, 2.81, 3.39, 4.07], 0.5, HP),
  'step-tile': steps('tile', [0.09, 1.54, 2.98, 5.82, 7.26, 8.56, 9.99], 0.5, HP),
  'step-rug': [0.12, 0.89, 1.58, 3.7, 5.15, 5.85].map((t, i) => level(fade(mix([[steps('slipper', [t], 0.42, 'highpass=f=50,lowpass=f=700')[0]], [one(`kenney/footstep_carpet_00${[0, 1, 3][i % 3]}`), -7, 0.02]]), 0.005, 0.15))),
  click: [one('sfx2/sfx100v2_switch_01', { out: 0.05 }), one('sfx1/switch_01', { af: 'highpass=f=300' }), one('mech1', { af: 'highpass=f=300' })],
  'switch-on': [one('toggle/light_switch_turn_on')], 'switch-off': [one('toggle/light_switch_turn_off')], 'switch-big': [one('bigswitch', { len: 0.9, af: HP, out: 0.4 })],
  lamp: [one('sfx1/switch_02', { af: 'highpass=f=200' }), one('sfx2/sfx100v2_switch_02', { af: 'highpass=f=200' })],
  'door-open': [one('door', { at: 6.0, len: 1.5, af: HP, out: 0.5 })], 'door-close': [one('door', { at: 7.7, len: 1.5, af: HP, out: 0.6 })],
  page: [4, 5, 6, 8].map((n) => one('flips/book_flip.' + n, { af: 'highpass=f=200,lowpass=f=9000' })),
  scribble: [one('pencil', { at: 0.3, len: 1.5, af: 'highpass=f=350', out: 0.2 }), one('pencil', { at: 4.5, len: 1.4, af: 'highpass=f=350', out: 0.2 }), one('pencil', { at: 8.35, len: 1.4, af: 'highpass=f=350', out: 0.2 })], sign: [one('sign', { af: 'highpass=f=350', out: 0.2 })], book: [one('rpg/bookClose', { af: 'lowpass=f=3500' }), one('rpg/bookPlace2', { af: 'lowpass=f=3500' })],
  cloth: ['cloth2', 'cloth3', 'cloth4'].map((n) => one('rpg/' + n, { af: 'highpass=f=120' })), grip: ['handleSmallLeather', 'handleSmallLeather2'].map((n) => one('rpg/' + n, { af: 'highpass=f=100' })), strap: ['clothBelt', 'clothBelt2'].map((n) => one('rpg/' + n, { af: 'highpass=f=120,lowpass=f=7000' })),
  foam: [one('rpg/dropLeather', { af: 'lowpass=f=700' }), one('rpg/cloth1', { af: 'lowpass=f=900' })],
  latch: [one('rpg/metalLatch'), one('rpg/metalClick'), one('mech1')], tap: [one('mech2', { head: 0.3 }), one('mech1', { af: 'lowpass=f=2500', head: 0.3 })], knob: [one('knob1'), one('knob2')], thread: [one('wind1', { len: 0.4, af: 'highpass=f=700,lowpass=f=8000' }), one('wind2', { len: 0.4, af: 'highpass=f=700,lowpass=f=8000' })], rattle: [one('rattle'), one('sfx2/sfx100v2_metal_05')],
  'metal-big': ['metal_07', 'metal_08', 'metal_09', 'metal_10'].map((n) => one('sfx1/' + n, { af: HP })), 'metal-mid': [one('metal/metal_slam_01'), one('sfx1/metal_01'), one('sfx1/metal_03'), one('sfx1/metal_05'), one('sfx2/sfx100v2_metal_hit_01')], 'metal-small': [one('metal/metal_hit_01'), one('metal/metal_hit_04'), one('sfx1/metal_02'), one('sfx2/sfx100v2_metal_02')],
  bar: [one('bar3', { af: HP }), one('bar4', { len: 1.6, af: HP, out: 0.6 })],
  glass: [one('sfx1/glass_02'), one('sfx1/glass_03'), one('sfx2/sfx100v2_glass_04'), one('sfx2/sfx100v2_glass_06')], wood: [...range('metal/wood_hit_', 3, 5), 'metal/wood_hit_08'].map((n) => one(n)), plastic: [one('home/Plastic_08'), ...range('kenney/impactGeneric_light_', 0, 2, 3).map((n) => one(n))],
  'thud-soft': range('kenney/impactSoft_heavy_', 0, 2, 3).map((n) => one(n)), 'thud-hard': range('kenney/impactPlate_light_', 0, 2, 3).map((n) => one(n)), 'thud-wood': range('kenney/impactPlank_medium_', 0, 2, 3).map((n) => one(n)),
  creak: [one('creak', { at: 23.7, len: 1.3, af: 'highpass=f=150,lowpass=f=5000', out: 0.4 }), one('creak', { at: 53.3, len: 0.9, af: 'highpass=f=150,lowpass=f=5000', out: 0.3 })],
};
// Things a long way off. A North American crossing signal (long, long, short, long) is cut together from one long blast.
const blast = (len) => fade(cut('horn', { at: 0.05, len, af: 'highpass=f=150,lowpass=f=1100,lowpass=f=1500' }), 0.12, 0.3);
const OWL = { owl: [level(far(fade(cut('owl', { len: 7.9, af: 'highpass=f=230,highpass=f=230,lowpass=f=650,lowpass=f=800,afftdn=nr=12' }), 0.1, 0.4), 0.3), -15)] };
const FAR = {
  dog: [level(far(fade(cut('dogA', { af: 'highpass=f=250,lowpass=f=1500' }), 0.02, 0.2)), -15), level(far(fade(cut('dogB', { at: 0.1, len: 6.8, af: 'highpass=f=250,lowpass=f=1500' }), 0.02, 0.2)), -15)],
  car: [level(fade(cut('car', { af: 'highpass=f=60,lowpass=f=900' }), 4, 8), -15)],
  train: [level(mix([[level(fade(cut('freight', { at: 6, len: 34, af: 'highpass=f=45,lowpass=f=350' }), 9, 14), -15), -7], [level(far(mix([[blast(2.4)], [blast(2.4), 0, 3.3], [blast(0.7), 0, 6.6], [blast(4), 0, 8.1]]), 0.7, 2.4), -15), 0, 5]]), -15)],
};

mkdirSync(OUT, { recursive: true }); for (const f of readdirSync(OUT)) rmSync(join(OUT, f));
const pcm = (x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength);
const enc = (name, x, ch, rate, kbps) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(R), '-ac', String(ch), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-ar', String(rate), '-b:a', kbps + 'k', join(OUT, name + '.mp3')], { input: pcm(x), maxBuffer: 1 << 30 });
const SYNC = 0.1, r5 = (v) => +v.toFixed(5);
/** Packs clips into one file. A click at 0.1 s lets the game measure how much delay its MP3 decoder adds. */
function sprite(name, set, rate, kbps) {
  const clips = {}, parts = []; let t = 0.4; const tick = new Float32Array(48); tick.fill(0.9, 0, 6); parts.push([tick, 0, SYNC]);
  for (const [k, list] of Object.entries(set)) clips[k] = list.map((x) => { const c = [r5(t), r5(x.length / R)]; parts.push([x, 0, t]); t = Math.ceil((t + x.length / R + 0.08) * 1000) / 1000; return c; });
  enc(name, mix([...parts, [new Float32Array(4800), 0, t]]), 1, rate, kbps); return { sync: SYNC, clips };
}
/** A loop: the tail is blended into the head, then the ends are repeated outside the loop so that decoder delay cannot leave a gap. */
const PAD = 0.25;
function loop(name, ref, { at, len, af = '', ch = 1, x = 2, rate = 32000, kbps = 56, db: target = -23 }) {
  const n = Math.round(len * R), m = Math.round(x * R), a = cut(ref, { at, len: len + x, af, ch }); if (a.length < (n + m) * ch) throw new Error(name + ' is too short');
  const y = a.slice(0, n * ch); for (let i = 0; i < m; i++) { const k = i / m; for (let c = 0; c < ch; c++) y[i * ch + c] = a[i * ch + c] * Math.sin(k * Math.PI / 2) + a[(n + i) * ch + c] * Math.cos(k * Math.PI / 2); }
  let s = 0; for (const v of y) s += v * v; const g = db(target) / Math.sqrt(s / y.length), p = Math.round(PAD * R) * ch, z = new Float32Array(y.length + 2 * p); for (let i = 0; i < z.length; i++) z[i] = Math.max(-0.95, Math.min(0.95, y[(i - p + y.length) % y.length] * g));
  enc(name, z, ch, rate, kbps); return { len: r5(n / R), pad: PAD };
}
// Mains hum in the French recordings is 50 Hz. This yard is in North America, so it is raised to 60.
const MAINS = `asetrate=${R * 1.2},aresample=${R}`;
const manifest = {
  fx: sprite('fx', FX, 44100, 112), far: sprite('far', FAR, 24000, 40), owl: sprite('owl', OWL, 24000, 40),
  loops: {
    crickets: loop('crickets', 'meadow', { at: 36, len: 22, ch: 2, x: 2, kbps: 80, af: 'highpass=f=700,treble=g=-5:f=5500' }), crickets2: loop('crickets2', 'meadow', { at: 200, len: 31, ch: 2, x: 2, kbps: 80, af: 'highpass=f=700,treble=g=-5:f=5500' }),
    leaves: loop('leaves', 'trees', { at: 65, len: 27, x: 3, af: 'highpass=f=120' }), gusts: loop('gusts', 'gusts', { at: 33, len: 24, x: 3, af: 'highpass=f=120' }),
    fridge: loop('fridge', 'fridge', { at: 5, len: 11, x: 0.5, af: MAINS, kbps: 48 }), tube: loop('tube', 'neon', { at: 0.5, len: 5, x: 0.5, af: MAINS + ',highpass=f=90', kbps: 48 }), room: loop('room', 'house', { at: 60, len: 17, x: 2, af: 'highpass=f=50,lowpass=f=1500', kbps: 40 }),
  },
};
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest) + '\n');

const esc = (s) => s.replace(/\|/g, '\\|');
writeFileSync(join(ROOT, 'docs/AUDIO_CREDITS.md'), `# Audio credits

Every recording in \`public/audio\`. \`tools/build-audio.mjs\` cuts, filters and mixes them and writes this file, so edit the script and not the table.

| Recording | Author | Source | Licence |
|---|---|---|---|
${[...used].map((k) => SRC[k]).map((s) => `| ${esc(s.title)} | ${s.by} | [${new URL(s.page).host}](${s.page}) | ${s.licence} |`).join('\n')}

The owl is the only recording that needs attribution. It is a file of its own, \`owl.mp3\`, which is shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Everything else is [CC0](https://creativecommons.org/publicdomain/zero/1.0/): BigSoundBank's [licence page](https://bigsoundbank.com/licenses.html) and each OpenGameArt and Kenney page say so.

The telescope motors and the room echoes are generated in \`src/game/audio.ts\`.
`);
for (const f of readdirSync(OUT)) console.log(f, statSync(join(OUT, f)).size);
