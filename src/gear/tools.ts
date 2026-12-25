/** Things you carry or wear that do not go on the telescope: headlamp, flashlight, compass, laser pen and hand controller. */
import * as THREE from 'three';
import { canvasTex, cyl, Kit, puck, rbox, tube, turned } from '../core/kit';
import { DEG } from '../core/noise';
import { SITE } from '../sky/ephem';
import { mats } from './materials';

const H = Math.PI / 2, glow = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
/** Origin at the lamp, which faces -Z. The strap loops behind it. */
export function buildHeadlamp() {
  const M = mats(), k = new Kit(), g = new THREE.Group(); k.add(M.black, rbox(0.066, 0.042, 0.028, 0.009, 4)); k.add(M.grey, rbox(0.058, 0.034, 0.006, 0.004, 3), 0, 0, -0.0145);
  k.add(M.steel, turned([[0.0125, 0], [0.0145, 0], [0.0145, 0.005], [0.0125, 0.004]], 32), -0.012, 0, -0.0165, [-H, 0, 0]); k.add(M.steel, turned([[0.0065, 0], [0.008, 0], [0.008, 0.004], [0.0065, 0.003]], 24), 0.017, 0, -0.0165, [-H, 0, 0]); k.add(M.anod, puck(0.006, 0.004, 0.001, 20), 0.018, 0.0225, 0);
  const s = new THREE.Shape(); s.absellipse(0, 0.088, 0.078, 0.094, 0, Math.PI * 2, false, 0); const h = new THREE.Path(); h.absellipse(0, 0.088, 0.0762, 0.0922, 0, Math.PI * 2, true, 0); s.holes.push(h); k.add(M.rubber, new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false, curveSegments: 48 }), 0, 0.0125, 0.008, [H, 0, 0]);
  g.add(k.build()); return { group: g, extra: { lens: null } };
}
/** Origin at the middle of the grip, light out of -Z. */
export function buildFlashlight() {
  const M = mats(), k = new Kit(), g = new THREE.Group(), lens = new THREE.Mesh(new THREE.CircleGeometry(0.0155, 32), glow(0.12, 0.012, 0.008)); lens.position.z = -0.0785; lens.rotation.y = Math.PI;
  k.at(0, 0, 0, [-H, 0, 0], () => { k.add(M.black, turned([[0, -0.062], [0.0125, -0.062], [0.0135, -0.06], [0.0135, 0.036], [0.019, 0.052], [0.0195, 0.078], [0.0185, 0.081], [0.016, 0.081], [0.0155, 0.077]], 48)); for (let i = 0; i < 9; i++) k.add(M.rubber, turned([[0.0135, 0], [0.0146, 0.0012], [0.0146, 0.0044], [0.0135, 0.0056]], 40), 0, -0.05 + i * 0.008, 0); k.add(M.anod, turned([[0.0192, 0], [0.0201, 0.001], [0.0201, 0.004], [0.0192, 0.005]], 48), 0, 0.066, 0); });
  k.add(M.rubber, puck(0.0055, 0.004, 0.001, 20), 0, 0.0142, -0.026); g.add(k.build(), lens); return { group: g, extra: { lens } };
}
/** A flat compass. The dial floats: its N points to magnetic north, and the star marks true north. */
export function buildCompass() {
  const M = mats(), k = new Kit(), g = new THREE.Group(), dial = new THREE.Group(); k.add(M.black, turned([[0, 0], [0.037, 0], [0.0385, 0.002], [0.0385, 0.011], [0.0365, 0.0135], [0.034, 0.0135], [0.034, 0.006], [0, 0.006]], 64)); for (let i = 0; i < 36; i++) k.add(M.blackGloss, rbox(0.002, 0.008, 0.002, 0.0006), Math.cos(i * 10 * DEG) * 0.0385, 0.0065, Math.sin(i * 10 * DEG) * 0.0385); k.add(M.redGlow, rbox(0.0012, 0.0006, 0.008, 0.0002), 0, 0.0138, -0.0355);
  const t = canvasTex(512, 512, (c) => { c.fillStyle = '#150806'; c.fillRect(0, 0, 512, 512); c.translate(256, 256); c.strokeStyle = c.fillStyle = '#ff6a4c'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 72; i++) { c.save(); c.rotate(i * 5 * DEG); c.lineWidth = i % 6 ? 2 : 5; c.beginPath(); c.moveTo(0, -244); c.lineTo(0, i % 6 ? -230 : -218); c.stroke(); if (i % 18 && i % 6 === 0) { c.font = '700 26px "B612"'; c.fillText(String(i * 5), 0, -196); } c.restore(); } ['N', 'E', 'S', 'W'].forEach((n, i) => { c.save(); c.rotate(i * 90 * DEG); c.font = `700 ${i ? 50 : 66}px "B612"`; c.fillText(n, 0, -184); c.restore(); }); c.fillStyle = '#ff3a1c'; c.beginPath(); c.moveTo(0, -140); c.lineTo(20, 0); c.lineTo(-20, 0); c.fill(); c.fillStyle = '#8c4a3c'; c.beginPath(); c.moveTo(0, 140); c.lineTo(20, 0); c.lineTo(-20, 0); c.fill();
    c.rotate(-SITE.magnetic * DEG); c.fillStyle = '#ffd9c4'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 7 : 17, a = i * 36 * DEG; c.lineTo(Math.sin(a) * r, -228 - Math.cos(a) * r); } c.fill(); c.strokeStyle = '#ffd9c4'; c.lineWidth = 3; c.setLineDash([9, 9]); c.beginPath(); c.moveTo(0, -205); c.lineTo(0, -40); c.stroke(); });
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.0325, 56).rotateX(-H), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.3, 0.3, 0.3) })); face.position.y = 0.0095; dial.add(face); g.add(k.build(), dial); return { group: g, extra: { dial } };
}
/** Origin at the grip, beam out of -Z. */
export function buildLaser() { const M = mats(), k = new Kit(); k.at(0, 0, 0, [-H, 0, 0], () => { k.add(M.blackGloss, turned([[0, -0.066], [0.0062, -0.066], [0.007, -0.064], [0.007, 0.06], [0.0055, 0.066], [0.002, 0.067]], 32)); k.add(M.gold, turned([[0.007, 0], [0.0076, 0.0008], [0.0076, 0.0036], [0.007, 0.0044]], 32), 0, 0.02, 0); k.add(M.steel, rbox(0.0028, 0.042, 0.0016, 0.0006), 0, -0.036, -0.0082); }); k.add(M.steel, puck(0.0026, 0.002, 0.0005, 14), 0, 0.0076, -0.012); return k.build(false); }

export const LCD = { w: 512, h: 208 };
/** The mount's hand controller. Origin at its middle, screen up, top towards -Z. */
export function buildController() {
  const M = mats(), g = new THREE.Group(), k = new Kit(); k.add(M.plastic, rbox(0.078, 0.026, 0.168, 0.012, 5)); k.add(M.rubber, rbox(0.082, 0.014, 0.12, 0.007, 4), 0, -0.004, 0.012); k.add(M.blackGloss, rbox(0.066, 0.004, 0.034, 0.003, 3), 0, 0.0125, -0.056);
  const key = (x: number, z: number, w: number, d: number, m: THREE.Material = M.rubber) => k.add(m, rbox(w, 0.007, d, 0.0026, 3), x, 0.0145, z); key(0, -0.012, 0.015, 0.012); key(0, 0.022, 0.015, 0.012); key(-0.0185, 0.005, 0.012, 0.015); key(0.0185, 0.005, 0.012, 0.015); key(-0.025, -0.026, 0.017, 0.009, M.grey); key(0, -0.028, 0.017, 0.009, M.anod); key(0.025, -0.026, 0.017, 0.009, M.grey); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) key(-0.021 + c * 0.021, 0.04 + r * 0.0135, 0.015, 0.0095, M.grey);
  const cable: [number, number, number][] = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 2 * 11, q = i / 90; cable.push([Math.cos(a) * 0.007, Math.sin(a) * 0.007 - q * q * 0.05, 0.088 + q * 0.13]); } k.add(M.rubber, tube(cable, 0.0021));
  g.add(k.build()); const c = document.createElement('canvas'); c.width = LCD.w; c.height = LCD.h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const s = new THREE.Mesh(new THREE.PlaneGeometry(0.061, 0.0248).rotateX(-H), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.7, 0.7, 0.7) })); s.position.set(0, 0.0148, -0.056); g.add(s); return { group: g, ctx: c.getContext('2d')!, tex: t };
}
export type Controller = ReturnType<typeof buildController>; void cyl;
