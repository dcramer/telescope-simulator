import type { Noise } from '../world/things';
import { clamp, lerp } from '../core/noise';

export type Surface = 'grass' | 'stone' | 'wood' | 'concrete' | 'tile' | 'rug';
export type Material = 'metal' | 'glass' | 'wood' | 'plastic' | 'rubber';
export type Zone = 'outside' | 'shed' | 'living' | 'kitchen' | 'bed' | 'bath' | 'den';
export type GearKind = 'base' | 'head' | 'weight' | 'scope' | 'finder' | 'diagonal' | 'barlow' | 'eyepiece' | 'filter' | 'mask' | 'control';
export interface Point { x: number; y: number; z: number }
export interface SoundContext { pos: Point; yaw: number; zone: Zone; doorOpen: boolean; breeze: number }

type Clip = [start: number, length: number];
interface Sprite { sync: number; clips: Record<string, Clip[]> }
interface Loop { len: number; pad: number }
interface Manifest { fx: Sprite; far: Sprite; owl: Sprite; loops: Record<string, Loop> }
type Room = 'yard' | 'shed' | 'room' | 'bath';
interface Play { gain?: number; rate?: number; at?: number; pos?: Point; cut?: number; bus?: AudioNode; far?: boolean; to?: Point }

/** Picks one of n, but never the last one again. */
export function pick(n: number, last = -1, r = Math.random()): number {
  if (n < 2) return 0; if (last < 0 || last >= n) return Math.min(n - 1, Math.floor(r * n));
  const i = Math.min(n - 2, Math.floor(r * (n - 1))); return i >= last ? i + 1 : i;
}

export interface Mix { night: number; cut: number; room: number; fridge: number; tube: number; reverb: Room; wet: number }
/** How the world sounds from each room: how much of the night gets in, how dull it is, and the echo. */
export function zoneMix(zone: Zone, doorOpen: boolean): Mix {
  const o = doorOpen;
  switch (zone) {
    case 'outside': return { night: 1, cut: 18000, room: 0, fridge: o ? 0.1 : 0, tube: 0.5, reverb: 'yard', wet: 0.05 };
    case 'shed': return { night: 0.55, cut: 3200, room: 0.15, fridge: 0, tube: 1, reverb: 'shed', wet: 0.28 };
    case 'living': return { night: o ? 0.55 : 0.14, cut: o ? 4500 : 650, room: 0.9, fridge: 0.5, tube: 0, reverb: 'room', wet: 0.18 };
    case 'kitchen': return { night: o ? 0.3 : 0.1, cut: o ? 1800 : 550, room: 0.8, fridge: 1, tube: 0, reverb: 'room', wet: 0.26 };
    case 'bath': return { night: o ? 0.1 : 0.05, cut: o ? 800 : 400, room: 0.7, fridge: 0.08, tube: 0, reverb: 'bath', wet: 0.6 };
    default: return { night: o ? 0.14 : 0.08, cut: o ? 900 : 450, room: 1, fridge: 0.12, tube: 0, reverb: 'room', wet: 0.14 };
  }
}
/** Levels of the outdoor beds. Cold nights have no insects, so the air itself is a little easier to hear. */
export function nightMix(warm: boolean, breeze: number): { crickets: number; leaves: number; gusts: number } {
  const b = clamp(breeze, 0, 1); return { crickets: warm ? 0.13 : 0, leaves: (warm ? 0.035 : 0.055) + 0.09 * b, gusts: 0.16 * b ** 1.6 };
}
/** Loudness from how fast it lands, pitch from how heavy it is. */
export function impactShape(mass: number, speed: number): { gain: number; rate: number } {
  const m = Math.max(0.02, mass); return { gain: speed < 0.12 ? 0 : clamp(clamp(speed / 5, 0, 1) ** 1.1 * (0.45 + 0.16 * Math.log2(1 + m)), 0.02, 0.9), rate: clamp((2 / m) ** 0.13, 0.7, 1.45) };
}
/** Exactly one turn of a loop. The sound just past the end is blended into the start, so the join is as smooth as the recording. */
export function seamless(d: Float32Array, start: number, len: number, blend: number): Float32Array<ArrayBuffer> {
  const y = new Float32Array(len); y.set(d.subarray(start, start + len));
  for (let i = 0; i < blend && start + len + i < d.length; i++) { const k = i / blend; y[i] = d[start + len + i] * (1 - k) + y[i] * k; } return y;
}

// What each part sounds like going on: [clip, level, seconds later, pitch].
type Layer = [clip: string, gain: number, at: number, rate: number];
const ATTACH: Record<GearKind, Layer[]> = {
  base: [['thud-soft', 0.3, 0, 1], ['metal-mid', 0.22, 0.01, 0.85], ['latch', 0.12, 0.16, 0.9]],
  head: [['metal-big', 0.24, 0, 0.95], ['knob', 0.13, 0.2, 0.95], ['knob', 0.1, 0.42, 1.02]],
  weight: [['metal-big', 0.24, 0, 1.12], ['thread', 0.07, 0.16, 0.8], ['knob', 0.12, 0.42, 0.9]],
  scope: [['tap', 0.26, 0, 0.7], ['metal-mid', 0.16, 0.03, 0.95], ['knob', 0.13, 0.26, 1], ['knob', 0.1, 0.48, 1.06]],
  control: [['tap', 0.1, 0, 1.5], ['latch', 0.12, 0.07, 1.5]],
  finder: [['tap', 0.2, 0, 1.05], ['latch', 0.1, 0.09, 1.15], ['knob', 0.08, 0.26, 1.2]],
  diagonal: [['tap', 0.18, 0, 1.15], ['metal-small', 0.045, 0.03, 0.9], ['knob', 0.08, 0.2, 1.25]],
  barlow: [['tap', 0.16, 0, 1.3], ['metal-small', 0.04, 0.03, 1], ['knob', 0.07, 0.2, 1.3]],
  eyepiece: [['tap', 0.17, 0, 1.2], ['latch', 0.05, 0.05, 1.3], ['knob', 0.08, 0.22, 1.3]],
  filter: [['glass', 0.025, 0, 1.3], ['thread', 0.07, 0.06, 1.25], ['thread', 0.06, 0.3, 1.35]],
  mask: [['plastic', 0.2, 0, 0.85], ['plastic', 0.1, 0.07, 1.05]],
};
const DETACH: Record<GearKind, Layer[]> = {
  base: [['latch', 0.12, 0, 0.9], ['metal-mid', 0.14, 0.12, 0.95], ['rattle', 0.07, 0.2, 0.9]],
  head: [['knob', 0.13, 0, 0.95], ['knob', 0.1, 0.18, 1], ['metal-mid', 0.17, 0.36, 0.95]],
  weight: [['knob', 0.12, 0, 0.9], ['thread', 0.07, 0.12, 0.85], ['metal-mid', 0.15, 0.36, 1.1]],
  scope: [['knob', 0.13, 0, 1], ['knob', 0.1, 0.2, 1.05], ['tap', 0.2, 0.38, 0.8]],
  control: [['latch', 0.1, 0, 1.4], ['tap', 0.07, 0.08, 1.6]],
  finder: [['knob', 0.08, 0, 1.2], ['tap', 0.13, 0.15, 1.1]], diagonal: [['knob', 0.08, 0, 1.25], ['tap', 0.11, 0.15, 1.2]], barlow: [['knob', 0.07, 0, 1.3], ['tap', 0.1, 0.14, 1.35]], eyepiece: [['knob', 0.08, 0, 1.3], ['tap', 0.1, 0.14, 1.3]],
  filter: [['thread', 0.07, 0, 1.3], ['thread', 0.05, 0.24, 1.2], ['glass', 0.02, 0.42, 1.3]], mask: [['plastic', 0.13, 0, 1], ['plastic', 0.07, 0.06, 1.15]],
};
const THUD: Record<Surface, string> = { grass: 'thud-soft', rug: 'thud-soft', stone: 'thud-hard', concrete: 'thud-hard', tile: 'thud-hard', wood: 'thud-wood' };
const FRIDGE: Point = { x: 5.9, y: 1.2, z: -13.5 }, TUBE: Point = { x: 8.6, y: 2.4, z: -0.7 };
// Neighbours. The road is beyond the house and the railway is well past it.
const FAR = { owl: { x: -40, y: 14, z: 34 }, dog: { x: 70, y: 1, z: 30 }, train: { x: 160, y: 4, z: -260 }, carA: { x: -120, y: 1, z: -50 }, carB: { x: 120, y: 1, z: -50 } };
const FULL = { gain: 0.9, knee: 0.65 };
const wobble = (a: number) => 1 + (Math.random() * 2 - 1) * a;

/** Recordings where good free ones exist (see docs/AUDIO_CREDITS.md) and synthesis for the motors and echoes. Silent until they have loaded. */
export class Sound {
  volume = 0.7; warm = true;
  /** Settles when loading has finished, whether or not it worked. */
  ready: Promise<void> = Promise.resolve();
  private c?: BaseAudioContext; private out!: GainNode; private sfx!: GainNode; private night!: GainNode; private nightCut!: BiquadFilterNode;
  private wet = {} as Record<Room, GainNode>; private beds: Record<string, GainNode> = {}; private motor?: { o: OscillatorNode; o2: OscillatorNode; w: BiquadFilterNode; g: GainNode };
  private sprites: Partial<Record<'fx' | 'far' | 'owl', { b: AudioBuffer; shift: number; clips: Record<string, Clip[]> }>> = {}; private last: Record<string, number> = {}; private voices = 0; private loading = false;
  private zone: Zone = 'outside'; private ajar = false; private breeze = 0.25; private pos: Point = { x: 0, y: 1.6, z: 0 }; private tube = false; private clock = 0; private tick = 0; private farT = 100 + Math.random() * 140; private farLast = ''; private owlAt = -1e9; private creaked = -1e9; private hits: Record<string, number> = {};

  /** Call from a click or key press. Tests can pass an OfflineAudioContext. */
  start(on?: BaseAudioContext) {
    if (this.c) { const c = this.c; if (c instanceof AudioContext) void c.resume().catch(() => {}); if (!this.sprites.fx && !this.loading) this.ready = this.load(); return; }
    try { this.build(on ?? new AudioContext()); } catch { this.c = undefined; return; }
    this.ready = this.load();
  }
  private build(c: BaseAudioContext) {
    this.c = c; const gain = (v: number, to?: AudioNode) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    // Volume comes last, so the limiter works the same at any setting. The compressor adds make-up gain by itself; the trim takes it off again.
    this.out = gain(this.volume, c.destination); const clip = c.createWaveShaper(), n = 2049, curve = new Float32Array(n), span = FULL.gain - FULL.knee;
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < FULL.knee ? a : FULL.knee + span * Math.tanh((a - FULL.knee) / span)); } clip.curve = curve; clip.connect(this.out);
    const trim = gain(0.56, clip), lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.18; lim.connect(trim);
    this.sfx = gain(2, lim); this.nightCut = c.createBiquadFilter(); this.nightCut.type = 'lowpass'; this.nightCut.frequency.value = 18000; this.nightCut.Q.value = 0.3; this.nightCut.connect(lim); this.night = gain(1, this.nightCut);
    // [seconds, brightness, first echoes in seconds]
    const rooms: Record<Room, [number, number, number[]]> = { yard: [1.1, 0.25, [0.061, 0.083, 0.117]], shed: [0.28, 0.35, [0.007, 0.011, 0.016, 0.021]], room: [0.38, 0.45, [0.009, 0.014, 0.022]], bath: [0.95, 0.9, [0.005, 0.008, 0.013, 0.019]] };
    for (const r of Object.keys(rooms) as Room[]) { const v = c.createConvolver(); v.buffer = this.echo(...rooms[r]); v.connect(lim); this.wet[r] = gain(r === 'yard' ? 0.05 : 0, v); this.sfx.connect(this.wet[r]); }
    const o = c.createOscillator(), o2 = c.createOscillator(), w = c.createBiquadFilter(), f = c.createBiquadFilter(), g = gain(0, this.sfx), half = gain(0.4, f); o.type = 'sawtooth'; o2.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 1500; w.type = 'bandpass'; w.Q.value = 4; w.frequency.value = 600;
    const s = c.createBufferSource(); s.buffer = this.hiss(2); s.loop = true; s.connect(w).connect(gain(0.8, f)); o.connect(half); o2.connect(half); f.connect(g); o.start(); o2.start(); s.start(); this.motor = { o, o2, w, g };
  }
  private hiss(secs: number) { const c = this.c!, b = c.createBuffer(1, Math.round(c.sampleRate * secs), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  /** A made-up room: a few early echoes, then noise that dies away, dull ones losing their highs faster. */
  private echo(secs: number, bright: number, early: number[]) {
    const c = this.c!, r = c.sampleRate, b = c.createBuffer(2, Math.round(r * secs), r);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let low = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length, k = bright * (1 - 0.7 * t); low += ((Math.random() * 2 - 1) - low) * k; d[i] = low * Math.exp(-6.9 * t) * Math.min(1, i / (r * 0.004)) * 0.5; } early.forEach((t, i) => { d[Math.round((t + ch * 0.0013) * r)] += (i % 2 ? -0.6 : 0.8) / (1 + i * 0.6); }); }
    return b;
  }

  private async load() {
    this.loading = true; const c = this.c!, base = import.meta.env.BASE_URL + 'audio/';
    const get = async (n: string) => { const r = await fetch(base + n); if (!r.ok) throw new Error(n); return r; };
    // Decoding at the file's own rate keeps the long recordings small in memory. Browsers that refuse get the usual rate.
    const decode = async (n: string, rate: number) => { const a = await (await get(n + '.mp3')).arrayBuffer(); try { return await new OfflineAudioContext(1, 1, rate).decodeAudioData(a.slice(0)); } catch { return c.decodeAudioData(a); } };
    try {
      const m = await (await get('manifest.json')).json() as Manifest;
      const sprite = async (k: 'fx' | 'far' | 'owl', rate: number) => { const b = await decode(k, rate), d = b.getChannelData(0); let at = 0; for (let i = 0, e = Math.min(d.length, b.sampleRate * 0.3); i < e; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i; this.sprites[k] = { b, shift: at / b.sampleRate - m[k].sync, clips: m[k].clips }; };
      const loop = async (k: string) => { const { len, pad } = m.loops[k], b = await decode(k, 32000), r = b.sampleRate, n = Math.round(len * r), y = c.createBuffer(b.numberOfChannels, n, r); for (let i = 0; i < b.numberOfChannels; i++) y.copyToChannel(seamless(b.getChannelData(i), Math.round(pad * r), n, Math.round(0.1 * r)), i); this.bed(k, y); };
      await sprite('fx', 44100); await Promise.allSettled([...Object.keys(m.loops).map(loop), sprite('far', 24000), sprite('owl', 24000)]);
    } catch { /* No sound is better than no game. */ }
    this.loading = false; this.settle(1.5);
  }
  /** Starts a loop, silent until settle() says how loud it is. */
  private bed(k: string, b: AudioBuffer) {
    const c = this.c!, g = this.beds[k] ??= c.createGain(); g.gain.value = 0; const from = (off: number, to: AudioNode) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(0, off * b.duration); };
    if (k === 'fridge' || k === 'tube') { from(0, g); g.connect(this.panner(k === 'fridge' ? FRIDGE : TUBE, 1.3)).connect(this.sfx); }
    else if (k === 'room') { from(0, g); g.connect(this.sfx); }
    else if (b.numberOfChannels === 2) { from(Math.random(), g); g.connect(this.night); }
    else { for (const [off, pan] of [[0, -0.7], [0.46, 0.7]]) { const p = c.createStereoPanner(); p.pan.value = pan; from(off, p); p.connect(g); } g.connect(this.night); }
    this.settle(1.5);
  }
  private panner(p: Point, ref: number, rolloff = 1.2) { const n = this.c!.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = ref; n.rolloffFactor = rolloff; n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; return n; }
  /** Moves every level towards what this place should sound like. */
  private settle(tau = 0.35) {
    if (!this.c) return; const t = this.c.currentTime, z = zoneMix(this.zone, this.ajar), n = nightMix(this.warm, this.breeze), s = this.clock, to = (p: AudioParam | undefined, v: number) => p?.setTargetAtTime(v, t, tau), g = (k: string) => this.beds[k]?.gain;
    const drift = 0.72 + 0.2 * Math.sin(s * 0.19) + 0.14 * Math.sin(s * 0.083 + 2), calm = 0.9 + 0.1 * Math.sin(s * 0.05);
    to(this.night.gain, z.night); to(this.nightCut.frequency, z.cut); to(g('crickets'), n.crickets * calm); to(g('crickets2'), n.crickets * 0.55); to(g('leaves'), n.leaves * drift); to(g('gusts'), n.gusts * drift * drift);
    to(g('room'), z.room * 0.018); to(g('fridge'), z.fridge * 0.1); to(g('tube'), this.tube ? z.tube * 0.045 : 0); for (const r of Object.keys(this.wet) as Room[]) to(this.wet[r].gain, r === z.reverb ? z.wet : 0);
  }

  /** Call every frame. Places the listener and moves the background towards the room you are in. */
  update(dt: number, ctx: SoundContext) {
    this.clock += dt; this.pos = { ...ctx.pos }; this.breeze = ctx.breeze; const moved = ctx.zone !== this.zone || ctx.doorOpen !== this.ajar; this.zone = ctx.zone; this.ajar = ctx.doorOpen; const c = this.c; if (!c) return;
    const l = c.listener, fx = -Math.sin(ctx.yaw), fz = -Math.cos(ctx.yaw), t = c.currentTime;
    if (l.positionX) { const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.02); set(l.positionX, ctx.pos.x); set(l.positionY, ctx.pos.y); set(l.positionZ, ctx.pos.z); set(l.forwardX, fx); set(l.forwardZ, fz); set(l.forwardY, 0); }
    else { l.setPosition(ctx.pos.x, ctx.pos.y, ctx.pos.z); l.setOrientation(fx, 0, fz, 0, 1, 0); }
    this.tick -= dt; if (moved || this.tick < 0) { this.tick = 0.25; this.settle(moved ? 0.25 : 0.8); }
    if ((this.farT -= dt) < 0) { this.farT = 150 + Math.random() * 270; this.faraway(); }
  }
  /** Now and then, something a long way off. */
  private faraway() {
    const all = ['dog', 'car', 'dog', 'car', 'train', 'owl'].filter((k) => k !== this.farLast), k = all[Math.floor(Math.random() * all.length)]; this.farLast = k;
    if (k === 'owl') return this.owl(); const bus = this.night;
    if (k === 'dog') this.play('dog', { gain: 0.05, pos: FAR.dog, far: true, bus }); if (k === 'train') this.play('train', { gain: 0.055, pos: FAR.train, far: true, bus });
    if (k === 'car') { const west = Math.random() < 0.5; this.play('car', { gain: 0.05, pos: west ? FAR.carA : FAR.carB, to: west ? FAR.carB : FAR.carA, far: true, bus }); }
  }

  private play(name: string, { gain = 1, rate = 1, at = 0, pos, cut, bus = this.sfx, far = false, to }: Play = {}) {
    const c = this.c, s = Object.values(this.sprites).find((x) => x.clips[name]); if (!c || !s || gain < 0.001 || this.voices > 40) return;
    const list = s.clips[name], i = (this.last[name] = pick(list.length, this.last[name])), [from, len] = list[i], t = c.currentTime + at, b = c.createBufferSource(), g = c.createGain(); b.buffer = s.b; b.playbackRate.value = rate; g.gain.value = gain; let n: AudioNode = b;
    if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; n = n.connect(f); } n = n.connect(g);
    if (pos) { const p = this.panner(pos, 2, far ? 0 : 1); if (to) { p.positionX.setValueAtTime(pos.x, t); p.positionX.linearRampToValueAtTime(to.x, t + len); p.positionZ.setValueAtTime(pos.z, t); p.positionZ.linearRampToValueAtTime(to.z, t + len); } n = n.connect(p); }
    n.connect(bus); this.voices++; b.onended = () => { this.voices--; n.disconnect(); }; b.start(t, Math.max(0, from + s.shift), len + 0.02);
  }
  private layers(l: Layer[], k = 1, pitch = 1) { const w = wobble(0.03); for (const [clip, gain, at, rate] of l) this.play(clip, { gain: gain * k * wobble(0.12), at: at * wobble(0.1), rate: rate * pitch * w }); }

  setVolume(v: number) { this.volume = v; if (this.c) this.out.gain.setTargetAtTime(clamp(v, 0, 1), this.c.currentTime, 0.03); }
  setWarm(w: boolean) { this.warm = w; this.settle(1.5); }

  // Moving about.
  /** One footstep. speed in m/s, load in kg carried. An old call passes true for stone and false for grass. */
  step(surface: Surface | boolean, speed = 2, load = 0) {
    const s = surface === true ? 'stone' : surface === false ? 'grass' : surface, k = clamp(load / 25, 0, 1), base = { grass: 0.13, stone: 0.15, concrete: 0.13, wood: 0.16, tile: 0.14, rug: 0.1 }[s];
    this.play(s === 'wood' && this.zone === 'outside' ? 'step-deck' : 'step-' + s, { gain: base * clamp(0.6 + speed * 0.2, 0.5, 1.6) * (1 + 0.6 * k) * wobble(0.15), rate: wobble(0.05) * (1 - 0.12 * k) });
    if (k > 0.2) { this.play(THUD[s], { gain: 0.07 * k, rate: 0.9, cut: 500 }); if (Math.random() < 0.3) this.play('rattle', { gain: 0.03 * k, rate: wobble(0.1), at: 0.05 }); }
  }
  /** Walking into a tripod. */
  bump(mass: number) { const { rate } = impactShape(mass, 1); this.play('metal-mid', { gain: 0.24, rate: rate * wobble(0.05) }); this.play('thud-soft', { gain: 0.14, cut: 400 }); this.play('rattle', { gain: 0.09, at: 0.04, rate: wobble(0.06) }); }
  /** The creak of a tripod going over. */
  topple() { this.creaked = this.c?.currentTime ?? 0; this.play('creak', { gain: 0.24, rate: 0.85 * wobble(0.05) }); this.play('rattle', { gain: 0.08, at: 0.12 }); }
  /** A telescope falling over: the creak, then the crash. */
  flop() { if (!this.c) return; if (this.c.currentTime - this.creaked > 1.5) this.topple(); const at = 0.55; this.play('thud-soft', { gain: 0.6, at, rate: 0.85 }); this.play('metal-big', { gain: 0.5, at: at + 0.01, rate: 0.85 }); this.play('bar', { gain: 0.26, at: at + 0.04 }); this.play('glass', { gain: 0.06, at: at + 0.06, rate: 0.9 }); this.play('rattle', { gain: 0.2, at: at + 0.22 }); }
  /** The tube swinging into the tripod legs. speed in m/s. */
  slam(speed: number) { const k = clamp(speed / 3, 0.15, 1), p = wobble(0.04); this.play('metal-big', { gain: 0.42 * k, rate: 1.05 * p }); this.play('bar', { gain: 0.22 * k, rate: 1.1 * p, at: 0.008 }); this.play('thud-hard', { gain: 0.16 * k, rate: 0.8 }); this.play('rattle', { gain: 0.24 * k, at: 0.06, rate: p }); if (k > 0.5) this.play('rattle', { gain: 0.1 * k, at: 0.27, rate: 1.1 * p }); }
  /** Something landing. mass in kg, speed in m/s. */
  impact(material: Material, mass: number, speed: number, surface: Surface, pos?: Point) {
    if (!this.c) return; const { gain, rate } = impactShape(mass, speed), key = material + surface, t = this.c.currentTime; if (!gain || t - (this.hits[key] ?? -1) < 0.05) return; this.hits[key] = t;
    const soft = surface === 'grass' || surface === 'rug', r = rate * wobble(0.05), clip = material === 'metal' ? (mass > 6 ? 'metal-big' : mass > 0.8 ? 'metal-mid' : 'metal-small') : material === 'rubber' ? 'tap' : material;
    this.play(clip, { gain: gain * (soft ? 0.4 : 0.8) * (material === 'rubber' ? 0.5 : 1), rate: material === 'rubber' ? r * 0.6 : r, cut: soft ? 2600 : undefined, pos });
    this.play(THUD[surface], { gain: gain * clamp(0.25 + mass / 12, 0.25, 0.9), rate: clamp(rate, 0.75, 1.3), pos }); if (surface === 'grass') this.play('step-grass', { gain: gain * 0.35, rate: 0.9, pos });
  }

  // Hands and gear.
  attach(kind: GearKind, mass: number) { this.layers(ATTACH[kind], clamp(0.85 + mass / 40, 0.85, 1.2), clamp((4 / Math.max(0.1, mass)) ** 0.05, 0.9, 1.12)); }
  detach(kind: GearKind, mass: number) { this.layers(DETACH[kind], clamp(0.85 + mass / 40, 0.85, 1.2), clamp((4 / Math.max(0.1, mass)) ** 0.05, 0.9, 1.12)); }
  foam() { this.play('foam', { gain: 0.22, rate: wobble(0.06) }); this.play('cloth', { gain: 0.05, at: 0.05, cut: 1500 }); }
  pickUp(mass: number) { const k = clamp(mass / 12, 0, 1); this.play('grip', { gain: 0.12, rate: wobble(0.06) }); this.play('cloth', { gain: 0.07 + 0.1 * k, at: 0.03, rate: lerp(1.05, 0.9, k) }); if (k > 0.25) this.play('rattle', { gain: 0.08 * k, at: 0.08, rate: 0.95 }); }
  putDown(mass: number, surface: Surface) { const k = clamp(mass / 15, 0.08, 1), r = impactShape(mass, 1).rate; this.play(THUD[surface], { gain: 0.1 + 0.25 * k, rate: clamp(r, 0.8, 1.3) }); this.play('tap', { gain: 0.1, rate: r }); if (mass > 3) this.play('rattle', { gain: 0.07 * k, at: 0.05 }); }
  pickup() { this.pickUp(1); }
  clunk(mass = 3) { const { rate } = impactShape(mass, 1), k = clamp(mass / 20, 0, 1); this.play(mass > 6 ? 'metal-big' : mass > 1.5 ? 'metal-mid' : 'tap', { gain: 0.16 + 0.12 * k, rate: rate * wobble(0.04) }); this.play('latch', { gain: 0.08, at: 0.07, rate: wobble(0.05) }); if (mass > 4) this.play('thud-soft', { gain: 0.25 * k }); }
  strap() { this.play('strap', { gain: 0.14, rate: wobble(0.04) }); this.play('cloth', { gain: 0.06, at: 0.2 }); this.play('tap', { gain: 0.05, at: 0.5, rate: 1.4 }); }
  sleeve() { this.play('cloth', { gain: 0.1, rate: 1.08 * wobble(0.05) }); }

  // Switches, doors and paper.
  click() { this.play('click', { gain: 0.12, rate: wobble(0.03) }); }
  lampClick() { this.play('lamp', { gain: 0.11, rate: 1.1 * wobble(0.03) }); }
  lightSwitch(on: boolean, big = false) { if (big) this.play('switch-big', { gain: 0.3, rate: on ? 1 : 0.94 }); else this.play(on ? 'switch-on' : 'switch-off', { gain: 0.2, rate: wobble(0.03) }); }
  /** The hum of the shed's white tubes, with the plink of them catching as they come on. */
  tubeLight(on: boolean) { if (on === this.tube) return; this.tube = on; if (!this.c) return; if (on) for (const [at, gain] of [[0.1, 0.035], [0.32, 0.02], [0.45, 0.03]]) this.play('glass', { gain, at, rate: 1.9 * wobble(0.05), pos: TUBE }); this.settle(on ? 0.4 : 0.03); }
  door(open: boolean) { this.play(open ? 'door-open' : 'door-close', { gain: 0.3, rate: wobble(0.02) }); if (!open) this.play('thud-wood', { gain: 0.12, at: 0.22, cut: 600 }); }
  /** Doors, drawers, taps and the rest of the house. */
  thing(n: Noise, pos: Point) {
    const p = (clip: string, gain: number, o: Play = {}) => this.play(clip, { gain, pos, rate: wobble(0.04), ...o });
    if (typeof n === 'object') {
      const c = this.c;
      if (!c) return;
      const pan = this.panner(pos, 1.2, 1), t = c.currentTime, len = n.decay ?? 0.6;
      pan.connect(this.sfx);
      // Ringing metal has a short, bright attack above the fundamental.
      for (const ratio of [1, 2.76, 5.4]) {
        const o = c.createOscillator(), v = c.createGain(), end = t + len / Math.sqrt(ratio);
        o.frequency.setValueAtTime(n.hz * ratio, t);
        if (n.slide) o.frequency.exponentialRampToValueAtTime(n.slide * ratio, end);
        v.gain.setValueAtTime(0, t);
        v.gain.linearRampToValueAtTime((n.gain ?? 0.09) / ratio ** 1.6, t + 0.005);
        v.gain.exponentialRampToValueAtTime(0.00001, end);
        o.connect(v).connect(pan);
        if (ratio === 1) o.onended = () => pan.disconnect();
        o.start(t); o.stop(end);
      }
    } else if (n === 'jingle') {
      for (const at of [0, 0.067, 0.19, 0.39]) p('metal-mid', 0.07, { at, rate: 2.2 * wobble(0.14) });
    } else if (n === 'ratchet') p('rattle', 0.07, { rate: 1.35 });
    else if (n === 'knock') p('tap', 0.1, { rate: 1.7 });
    else if (n === 'rustle') p('page', 0.11);
    else if (n === 'cupboard') { p('latch', 0.05, { rate: 1.3 }); p('creak', 0.02, { rate: 1.6 }); } else if (n === 'cupboard-shut') p('thud-wood', 0.12, { at: 0.24, rate: 1.5 }); else if (n === 'drawer') { p('bar', 0.05, { cut: 2600, rate: 1.1 }); p('rattle', 0.035, { at: 0.12 }); } else if (n === 'drawer-shut') { p('bar', 0.04, { cut: 2600, rate: 1.25 }); p('thud-wood', 0.1, { at: 0.2, rate: 1.3 }); p('rattle', 0.04, { at: 0.2 }); }
    else if (n === 'fridge') { p('cloth', 0.12, { rate: 0.7 }); p('glass', 0.03, { at: 0.12 }); } else if (n === 'fridge-shut') { p('thud-wood', 0.14, { at: 0.28, cut: 500 }); p('glass', 0.035, { at: 0.3 }); } else if (n === 'door') { p('latch', 0.1); p('creak', 0.05, { at: 0.1 }); } else if (n === 'doorshut') { p('creak', 0.03); p('door-close', 0.2, { at: 0.2 }); } else if (n === 'locked') { p('latch', 0.14); p('rattle', 0.12, { at: 0.12 }); p('latch', 0.1, { at: 0.32 }); }
    else if (n === 'knob') { p('click', 0.1); p('click', 0.08, { at: 0.12 }); } else if (n === 'tap') p('grip', 0.08, { rate: 1.3 }); else if (n === 'lid') p('tap', 0.16, { at: 0.22, rate: 0.9 }); else if (n === 'toast') p('latch', 0.16, { rate: 0.85 }); else if (n === 'pop') { p('latch', 0.2, { rate: 1.15 }); p('metal-mid', 0.05, { at: 0.01, rate: 1.5 }); } else if (n === 'cloth') { p('cloth', 0.16); p('rattle', 0.05, { rate: 1.4 }); p('cloth', 0.1, { at: 0.4 }); } else if (n === 'blind') { p('cloth', 0.1, { rate: 1.3 }); p('bar', 0.05, { rate: 1.6 }); } else if (n === 'key') p('click', 0.1); else if (n === 'spin') p('bar', 0.03, { rate: 1.8 });
    else if (n === 'flush') this.gush(pos, 520, 0.22, 5.5); else if (n === 'squeak') this.squeak(pos);
  }
  /** Running water: soft noise at the tap. `len` is for a flush, which rises and dies away. */
  private gush(pos: Point, hz: number, vol: number, len = 0) {
    const c = this.c; if (!c) return null; if (!this.white) { this.white = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const b = c.createBufferSource(), f = c.createBiquadFilter(), h = c.createBiquadFilter(), g = c.createGain(), p = this.panner(pos, 1.2, 1), t = c.currentTime; b.buffer = this.white; b.loop = true; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 0.5; h.type = 'lowpass'; h.frequency.value = hz * 4; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.25); b.connect(f).connect(h).connect(g).connect(p); p.connect(this.sfx);
    if (len) { g.gain.setTargetAtTime(0, t + len * 0.35, len * 0.2); f.frequency.setTargetAtTime(hz * 0.5, t + 0.4, len * 0.3); } b.start(); if (len) b.stop(t + len * 1.6); b.onended = () => p.disconnect(); return () => { g.gain.setTargetAtTime(0, c.currentTime, 0.08); b.stop(c.currentTime + 0.6); };
  }
  private white?: AudioBuffer; private flows = new Map<string, () => void>();
  /** Keeps the sound of every open tap going. */
  water(on: Map<string, Point>) { for (const [id, at] of on) if (!this.flows.has(id)) { const s = this.gush(at, id === 'tub' || id === 'tub2' ? 900 : 1900, 0.09); if (s) this.flows.set(id, s); } for (const [id, s] of this.flows) if (!on.has(id)) { s(); this.flows.delete(id); } }
  private squeak(pos: Point) { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(), p = this.panner(pos, 1.2, 1), t = c.currentTime; o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 2100; f.Q.value = 2.5; for (const [a, v] of [[0, 620], [0.05, 1180], [0.13, 980], [0.2, 700], [0.24, 900], [0.34, 560]]) o.frequency[a ? 'linearRampToValueAtTime' : 'setValueAtTime'](v, t + a); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.linearRampToValueAtTime(0.02, t + 0.17); g.gain.linearRampToValueAtTime(0.06, t + 0.22); g.gain.linearRampToValueAtTime(0, t + 0.36); o.connect(f).connect(g).connect(p); p.connect(this.sfx); o.start(t); o.stop(t + 0.4); o.onended = () => p.disconnect(); }
  page() { this.play('page', { gain: 0.15, rate: wobble(0.05) }); }
  scribble() { this.play('scribble', { gain: 0.1, rate: wobble(0.05) }); }
  logged() { this.play('sign', { gain: 0.12 }); this.play('book', { gain: 0.13, at: 1.75 }); }
  thunk() { this.play('switch-big', { gain: 0.3, rate: 0.9, cut: 1400, pos: { x: this.pos.x + 9, y: 3, z: this.pos.z } }); }

  owl() { const t = this.c?.currentTime ?? 0; if (t - this.owlAt < 45) return; this.owlAt = t; this.play('owl', { gain: 0.075, pos: FAR.owl, far: true, bus: this.night }); }
  /** Slew motors: 0 is silent, 1 is full speed. */
  slew(v: number) { if (!this.motor || !this.c) return; const t = this.c.currentTime, m = this.motor; m.g.gain.setTargetAtTime(v > 0.01 ? 0.012 + 0.018 * v : 0, t, 0.05); m.o.frequency.setTargetAtTime(90 + 430 * v, t, 0.08); m.o2.frequency.setTargetAtTime(181 + 867 * v, t, 0.08); m.w.frequency.setTargetAtTime(500 + 1400 * v, t, 0.08); }
}
