/** Etched and illuminated marks inside finders and the polar scope, drawn over the optical view. */
export class Reticle {
  el = document.createElement('canvas'); private c = this.el.getContext('2d')!;
  constructor() { this.el.className = 'reticle'; document.body.append(this.el); }
  resize(w: number, h: number) { this.el.width = w; this.el.height = h; }
  clear() { this.c.clearRect(0, 0, this.el.width, this.el.height); }
  private setup(alpha: number, w = 1.4) { this.clear(); const c = this.c, k = this.el.height / 900; c.globalAlpha = alpha; c.strokeStyle = c.fillStyle = '#ff3a26'; c.lineWidth = w * k; c.shadowColor = '#ff2010'; c.shadowBlur = 5 * k; return { c, k, x: this.el.width / 2, y: this.el.height / 2 }; }
  cross(r: number, a = 0.75) { const { c, x, y } = this.setup(a, 1.2); c.beginPath(); for (const [dx, dy] of [[1, 0], [0, 1]]) { c.moveTo(x - dx * r, y - dy * r); c.lineTo(x - dx * r * 0.03, y - dy * r * 0.03); c.moveTo(x + dx * r * 0.03, y + dy * r * 0.03); c.lineTo(x + dx * r, y + dy * r); } c.stroke(); }
  /** The edge of the little window you look through. */
  private glass(c: CanvasRenderingContext2D, k: number, x: number, y: number, r: number, a: number) { c.save(); c.globalAlpha = a * 0.16; c.shadowBlur = 0; c.strokeStyle = '#8d8a86'; c.lineWidth = 5 * k; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.restore(); }
  /** `on` is the brightness knob, 0 to 1. Turned right up, the light spills round the marks and hides faint stars, as on a real one. */
  private lit(c: CanvasRenderingContext2D, k: number, a: number, on: number) { c.globalAlpha = a * Math.min(1, 0.06 + on * 1.25); c.shadowBlur = (1 + 15 * on * on) * k; if (on > 0.7) c.strokeStyle = c.fillStyle = `rgb(255,${58 + 90 * (on - 0.7) / 0.3 | 0},${38 + 60 * (on - 0.7) / 0.3 | 0})`; }
  dot(a = 1, r = 0, on = 0.55) { const { c, k, x, y } = this.setup(a); if (r) this.glass(c, k, x, y, r, a); this.lit(c, k, a, on); c.beginPath(); c.arc(x, y, (1.7 + on * 0.9) * k, 0, 7); c.fill(); }
  bullseye(ppd: number, a = 0.8, r = 0, on = 0.55) { const { c, k, x, y } = this.setup(a, 1.2); if (r) this.glass(c, k, x, y, r, a); this.lit(c, k, a, on); for (const d of [0.5, 2, 4]) { c.beginPath(); for (let i = 0; i < 4; i++) { const g = d === 0.5 ? 0 : 0.07; c.moveTo(x + Math.cos(i * Math.PI / 2 + g) * d / 2 * ppd, y + Math.sin(i * Math.PI / 2 + g) * d / 2 * ppd); c.arc(x, y, d / 2 * ppd, i * Math.PI / 2 + g, (i + 1) * Math.PI / 2 - g); } c.stroke(); } }
  /** Clock face for Polaris: `mx,my` is where the star belongs right now, in pixels from the centre with y up. */
  polar(r: number, ring: number, mx: number, my: number, a: number, on = 0, small = 0) {
    const { c, k, x, y } = this.setup(a * 0.5, 1); c.beginPath(); for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { c.moveTo(x + dx * r, y + dy * r); c.lineTo(x + dx * ring * 0.3, y + dy * ring * 0.3); } c.stroke(); c.globalAlpha = a * 0.8; c.beginPath(); c.arc(x, y, ring, 0, 7); c.stroke();
    c.font = `${11 * k}px "B612 Mono"`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 24; i++) { const an = i / 24 * Math.PI * 2, l = i % 2 ? 5 * k : 9 * k; c.beginPath(); c.moveTo(x + Math.sin(an) * ring, y - Math.cos(an) * ring); c.lineTo(x + Math.sin(an) * (ring + l), y - Math.cos(an) * (ring + l)); c.stroke(); if (i % 6 === 0) c.fillText(String(i / 2 || 12), x + Math.sin(an) * (ring + 20 * k), y - Math.cos(an) * (ring + 20 * k)); }
    c.globalAlpha = a; c.lineWidth = (2.2 + on * 1.4) * k; if (on > 0) { c.strokeStyle = `rgb(255,${58 + 130 * on | 0},${38 + 90 * on | 0})`; c.shadowBlur = (5 + 16 * on) * k; } c.beginPath(); c.arc(x + mx, y - my, small || 13 * k, 0, 7); c.stroke();
  }
}
