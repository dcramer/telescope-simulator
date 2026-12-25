import * as THREE from 'three';
import { LCD } from '../gear/tools';
import { PAD_REST } from '../gear/rig';
import { DEG } from '../core/noise';
import { TARGETS, type Target } from '../sky/catalog';
import type { Game } from './game';

export interface Goal { id: string; name: string; dir: () => THREE.Vector3; target?: Target }
type Stage = 'polar' | 'star' | 'moving' | 'centre' | 'list';
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** The hand controller for the equatorial mounts. It has to know where one star is before it can find anything else. */
export class Pad {
  aligned = false; star: Goal | null = null; waiting = false; goal: Goal | null = null; sel = 0; private shown = '';
  constructor(private g: Game) {}
  get model() { const m = this.g.models.controller; return { group: m.group, ctx: m.extra.ctx as CanvasRenderingContext2D, tex: m.extra.tex as THREE.Texture, tail: m.extra.tail as THREE.Object3D }; }
  reset() { this.aligned = this.waiting = false; this.star = this.goal = null; this.sel = 0; }
  get stage(): Stage { const g = this.g; return this.goal ? 'moving' : !g.progress.polarDone ? 'polar' : this.aligned ? 'list' : this.waiting ? 'centre' : 'star'; }
  /** What can be chosen now, highest first. The current target comes first. */
  list(): Goal[] {
    const g = this.g, up = (d: THREE.Vector3) => Math.asin(d.y) / DEG;
    if (!this.aligned) return g.sky.names.filter((s) => s.mag < 2.3 && s.name !== 'Polaris').map((s) => ({ id: s.name, name: s.name, dir: () => g.sky.eph.toWorld(s.dir) })).filter((s) => { const a = up(s.dir()); return a > 22 && a < 78 && !!g.rig.solve(s.dir(), true); }).sort((a, b) => b.dir().y - a.dir().y).slice(0, 7);
    return TARGETS.map((t) => ({ id: t.id, name: t.name, target: t, dir: () => g.targetDir(t) })).filter((t) => up(t.dir()) > 8).sort((a, b) => (b.id === g.target?.id ? 9 : b.dir().y) - (a.id === g.target?.id ? 9 : a.dir().y));
  }
  /** Hangs it back on the side of the mount. */
  hang(on: THREE.Object3D) { const m = this.model.group; if (m.parent === on) return; on.add(m); m.position.copy(PAD_REST.p); m.quaternion.copy(PAD_REST.q); m.scale.setScalar(1); }
  key(c: string) {
    const g = this.g, st = this.stage, l = st === 'star' || st === 'list' ? this.list() : [];
    if (c === 'KeyW' || c === 'ArrowUp' || c === 'KeyS' || c === 'ArrowDown') { if (st === 'centre') { this.waiting = false; this.star = null; this.sel = 0; g.sound.click(); return; } if (l.length) { this.sel = (this.sel + (c === 'KeyW' || c === 'ArrowUp' ? -1 : 1) + l.length) % l.length; g.sound.click(); } return; }
    if (c === 'KeyE' || c === 'Enter') { g.sound.click(); if (st === 'star' || st === 'list') { const t = l[Math.min(this.sel, l.length - 1)]; if (t) g.sendTo(t); } else if (st === 'polar') g.leave(); else if (st === 'centre') g.sendTo(this.star!); }
  }
  lines(): string[] {
    const l = this.list(), i = Math.min(this.sel, Math.max(0, l.length - 1)), t = l[i], a = t?.dir(), at = a ? `${Math.round(Math.asin(a.y) / DEG)}° up, ${POINTS[Math.round(((Math.atan2(a.x, -a.z) / DEG + 360) % 360) / 45) % 8]}` : '';
    switch (this.stage) { case 'polar': return ['Not ready yet', 'Polar align', 'the mount first', '']; case 'moving': return ['Moving to', this.goal!.name, '', 'Please wait']; case 'centre': return ['Centre in eyepiece', this.star!.name, 'E  go to it again', 'W S  other star']; case 'star': return ['Choose a star to start', `> ${t?.name ?? 'None are up'}`, at, `${i + 1} of ${l.length}`]; default: return ['Go to', `> ${t?.name ?? 'Nothing is up'}`, at, `${i + 1} of ${l.length}`]; }
  }
  draw() {
    const L = this.lines(), s = L.join('|'); if (s === this.shown) return; this.shown = s; const c = this.model.ctx, { w, h } = LCD; c.fillStyle = '#1c0503'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff5236'; c.textBaseline = 'middle'; c.font = '400 32px "B612 Mono"'; c.fillText(L[0], 18, 30, w - 36); c.font = '700 48px "B612 Mono"'; c.fillText(L[1], 18, 85, w - 36); c.font = '400 34px "B612 Mono"'; c.fillText(L[2], 18, 138, w - 36); c.fillText(L[3], 18, 180, w - 36); this.model.tex.needsUpdate = true;
  }
}
