import { lerp } from '../core/noise';
/** Every sound is synthesised, so there is nothing to download. */
export class Sound {
  private c?: AudioContext; private out!: GainNode; private motor?: { o: OscillatorNode; o2: OscillatorNode; g: GainNode }; private noise!: AudioBuffer; private night?: GainNode; volume = 0.7; warm = true;
  start() {
    if (this.c) { void this.c.resume(); return; }
    const c = (this.c = new AudioContext()); this.out = c.createGain(); this.out.gain.value = this.volume; this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 0.5; const g = c.createGain(); g.gain.value = 0.035; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.07; lg.gain.value = 0.02; l.connect(lg).connect(g.gain); l.start(); wind.connect(f).connect(g).connect(this.out); wind.start();
    this.night = c.createGain(); this.night.gain.value = this.warm ? 1 : 0; this.night.connect(this.out); for (let i = 0; i < 4; i++) this.cricket(i);
    const o = c.createOscillator(), o2 = c.createOscillator(), mg = c.createGain(), mf = c.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'square'; mf.type = 'lowpass'; mf.frequency.value = 1400; mg.gain.value = 0; o.connect(mf); o2.connect(mf); mf.connect(mg).connect(this.out); o.start(); o2.start(); this.motor = { o, o2, g: mg };
  }
  setVolume(v: number) { this.volume = v; if (this.c) this.out.gain.value = v; }
  setWarm(w: boolean) { this.warm = w; if (this.night) this.night.gain.value = w ? 1 : 0; }
  private cricket(i: number) {
    const c = this.c!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.value = 3900 + i * 310; g.gain.value = 0; p.pan.value = -0.9 + i * 0.6; o.connect(g).connect(p).connect(this.night!); o.start();
    const chirp = () => { const t = c.currentTime + 0.05, n = 3 + (Math.random() * 3 | 0), a = 0.0045 + Math.random() * 0.004; for (let k = 0; k < n; k++) { g.gain.setValueAtTime(0, t + k * 0.055); g.gain.linearRampToValueAtTime(a, t + k * 0.055 + 0.012); g.gain.linearRampToValueAtTime(0, t + k * 0.055 + 0.04); } setTimeout(chirp, 600 + Math.random() * 1500 * (i + 1)); }; setTimeout(chirp, i * 700);
  }
  private burst(freq: number, q: number, len: number, vol: number, type: BiquadFilterType = 'bandpass', at = 0) {
    if (!this.c) return; const c = this.c, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 3, len + 0.05);
  }
  private tone(freq: number, len: number, vol: number, at = 0, type: OscillatorType = 'sine', to = freq) {
    if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  click() { this.burst(3200, 3, 0.03, 0.25); this.tone(1800, 0.02, 0.05); }
  clunk(mass = 3) { const k = Math.min(1, mass / 20), f = lerp(900, 170, k); this.burst(f, 1.2, 0.09 + k * 0.08, 0.35 + k * 0.3); this.tone(f * 0.6, 0.12 + k * 0.12, 0.16 + k * 0.2, 0, 'triangle', f * 0.35); this.burst(4200, 4, 0.025, 0.12, 'bandpass', 0.05); }
  pickup() { this.burst(1400, 0.8, 0.07, 0.14); this.burst(2600, 2, 0.04, 0.08, 'bandpass', 0.05); }
  flop() { this.tone(210, 0.7, 0.13, 0, 'sawtooth', 70); this.burst(300, 0.7, 0.4, 0.5, 'lowpass', 0.55); this.tone(80, 0.4, 0.5, 0.55, 'sine', 45); this.burst(2500, 3, 0.05, 0.2, 'bandpass', 0.6); }
  step(stone: boolean) { this.burst(stone ? 900 : 480, 0.9, stone ? 0.05 : 0.09, stone ? 0.07 : 0.06, stone ? 'bandpass' : 'lowpass'); }
  page() { this.burst(2400, 0.6, 0.16, 0.09); this.burst(3600, 0.7, 0.1, 0.06, 'highpass', 0.07); }
  scribble() { for (let i = 0; i < 7; i++) this.burst(3000 + Math.random() * 1500, 2, 0.05, 0.05, 'bandpass', i * 0.075); }
  logged() { this.scribble(); [659, 880, 1318].forEach((f, i) => this.tone(f, 1.1, 0.045, 0.45 + i * 0.13)); }
  thunk() { this.burst(700, 2, 0.05, 0.4); this.tone(120, 0.15, 0.2); }
  owl() { for (const [f, t, l] of [[340, 0, 0.35], [330, 0.55, 0.16], [330, 0.8, 0.16], [325, 1.15, 0.5]] as const) this.tone(f, l, 0.018, t, 'sine', f * 0.93); }
  /** Slew motors: 0 is silent, 1 is full speed. */
  slew(v: number) { if (!this.motor || !this.c) return; const t = this.c.currentTime, m = this.motor; m.g.gain.setTargetAtTime(v > 0.01 ? 0.012 + 0.02 * v : 0, t, 0.05); m.o.frequency.setTargetAtTime(90 + 520 * v, t, 0.08); m.o2.frequency.setTargetAtTime(181 + 1043 * v, t, 0.08); }
}
