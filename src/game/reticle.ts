/** Etched and illuminated marks inside finders and the polar scope, drawn over the optical view. */
export class Reticle {
  el = document.createElement('canvas'); private c = this.el.getContext('2d')!;
  constructor() { this.el.className = 'reticle'; document.body.append(this.el); }
  resize(w: number, h: number) { this.el.width = w; this.el.height = h; }
  clear() { this.c.clearRect(0, 0, this.el.width, this.el.height); }
  private setup(alpha: number, w = 1.4) { this.clear(); const c = this.c, k = this.el.height / 900; c.globalAlpha = alpha; c.strokeStyle = c.fillStyle = '#ff3a26'; c.lineWidth = w * k; c.shadowColor = '#ff2010'; c.shadowBlur = 5 * k; return { c, k, x: this.el.width / 2, y: this.el.height / 2 }; }
  cross(r: number, a = 0.75) { const { c, x, y } = this.setup(a, 1.2); c.beginPath(); for (const [dx, dy] of [[1, 0], [0, 1]]) { c.moveTo(x - dx * r, y - dy * r); c.lineTo(x - dx * r * 0.03, y - dy * r * 0.03); c.moveTo(x + dx * r * 0.03, y + dy * r * 0.03); c.lineTo(x + dx * r, y + dy * r); } c.stroke(); }
  dot(a = 1) { const { c, k, x, y } = this.setup(a); c.shadowBlur = 14 * k; c.beginPath(); c.arc(x, y, 3.2 * k, 0, 7); c.fill(); }
  bullseye(ppd: number, a = 0.8) { const { c, x, y } = this.setup(a, 1.8); for (const d of [0.5, 2, 4]) { c.beginPath(); for (let i = 0; i < 4; i++) { const g = d === 0.5 ? 0 : 0.07; c.moveTo(x + Math.cos(i * Math.PI / 2 + g) * d / 2 * ppd, y + Math.sin(i * Math.PI / 2 + g) * d / 2 * ppd); c.arc(x, y, d / 2 * ppd, i * Math.PI / 2 + g, (i + 1) * Math.PI / 2 - g); } c.stroke(); } }
  /** Clock face for Polaris: `mx,my` is where the star belongs right now, in pixels from the centre with y up. */
  polar(r: number, ring: number, mx: number, my: number, a: number, star?: { x: number; y: number }) {
    const { c, k, x, y } = this.setup(a, 1.2); c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.stroke(); c.beginPath(); c.arc(x, y, ring, 0, 7); c.stroke();
    c.font = `${11 * k}px "B612 Mono"`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 24; i++) { const an = i / 24 * Math.PI * 2, l = i % 2 ? 5 * k : 9 * k; c.beginPath(); c.moveTo(x + Math.sin(an) * ring, y - Math.cos(an) * ring); c.lineTo(x + Math.sin(an) * (ring + l), y - Math.cos(an) * (ring + l)); c.stroke(); if (i % 6 === 0) c.fillText(String(i / 2 || 12), x + Math.sin(an) * (ring + 20 * k), y - Math.cos(an) * (ring + 20 * k)); }
    c.lineWidth = 1.8 * k; c.beginPath(); c.arc(x + mx, y - my, 9 * k, 0, 7); c.stroke();
    if (star && Math.hypot(star.x, star.y) < r * 0.96) { const X = x + star.x, Y = y - star.y, s = star.x > r * 0.4 ? -1 : 1; c.globalAlpha = a * 0.9; c.lineWidth = k; c.beginPath(); c.moveTo(X + s * 13 * k, Y - 13 * k); c.lineTo(X + s * 34 * k, Y - 34 * k); c.stroke(); c.font = `700 ${24 * k}px "B612"`; c.textAlign = s > 0 ? 'left' : 'right'; c.fillText('Polaris', X + s * 38 * k, Y - 38 * k); }
  }
}
