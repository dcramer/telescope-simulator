import { traced } from '../world/traced';
import * as THREE from 'three';
import { Kit, box, canvasTex, cyl, extrude, knurl, metricUV, puck, rbox, tube, turned } from '../core/kit';
import { mats } from './materials';
import { EYEPIECES, SCOPES, type EyepieceId, type FinderId, type ScopeId, type ScopeSpec } from './specs';

const PI = Math.PI, H = PI / 2;
export const frame = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
/** Printed lettering on a transparent decal. */
function decal(text: string, w: number, h: number, o: { color?: string; size?: number; sub?: string; align?: CanvasTextAlign; mono?: boolean } = {}) {
  const W = 1024, Hh = Math.round(1024 * h / w), t = canvasTex(W, Hh, (c) => {
    c.fillStyle = o.color ?? '#111'; c.textAlign = o.align ?? 'center'; c.textBaseline = 'middle'; const s = o.size ?? 0.6; c.font = `700 ${Hh * s}px ${o.mono ? '"B612 Mono"' : '"B612"'}, sans-serif`; c.letterSpacing = `${Hh * s * 0.06}px`;
    const x = o.align === 'left' ? 10 : W / 2; c.fillText(text, x, o.sub ? Hh * 0.36 : Hh / 2, W - 20); if (o.sub) { c.font = `400 ${Hh * s * 0.42}px "B612", sans-serif`; c.fillText(o.sub, x, Hh * 0.8, W - 20); }
  });
  return new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
}
/** Wraps a decal round a tube whose axis is Y; `a` is the angle its middle faces, measured from +Z towards +X. */
const wrap = (r: number, w: number, h: number, a: number) => { const th = h / r; return new THREE.CylinderGeometry(r + 0.0004, r + 0.0004, w, 24, 1, true, a - th / 2, th); };
/** Text that runs along the tube. */
function along(k: Kit, m: THREE.Material, r: number, y: number, w: number, h: number, a: number, flip = false) {
  const g = wrap(r, w, h, a), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); flip ? uv.setXY(i, 1 - v, u) : uv.setXY(i, v, 1 - u); } k.add(m, g, 0, y, 0);
}
const screw = (k: Kit, m: THREE.Material, x: number, y: number, z: number, r = 0.0035, rot: [number, number, number] = [0, 0, 0]) => { k.at(x, y, z, rot, () => { k.add(m, puck(r, 0.003, 0.0006, 14), 0, 0.0015, 0); k.add(mats().blackGloss, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.0004, 6), 0, 0.0031, 0); }); };

export interface ScopeModel { group: THREE.Group; cap: THREE.Object3D; finder: THREE.Object3D; port: THREE.Object3D; front: THREE.Object3D; axis: number }

/** Origin: underside of the dovetail bar, where it meets a mount. The tube looks along -Z with +Y up. */
export function buildScope(id: ScopeId): ScopeModel {
  const s = SCOPES[id], M = mats(), k = new Kit(), rail = id === 'dob' ? 0 : id === 'sct14' ? 0.026 : 0.018, axis = s.r + rail + (id === 'refractor' || id === 'newtonian' ? 0.012 : 0);
  const group = new THREE.Group(), cap = new THREE.Group(); let finder: THREE.Object3D, port: THREE.Object3D, front: number; const r = s.r, L = s.len;
  const tubeFrame = (kit: Kit, f: () => void) => kit.at(0, axis, 0, [-H, 0, 0], f); // local y = towards the sky, z = up
  const dove = (len: number, w = 0.044, m: THREE.Material = M.steel) => k.add(m, metricUV(extrude([[-w / 2, 0], [w / 2, 0], [w / 2 - 0.009, 0.016], [-w / 2 + 0.009, 0.016]], len, 0.001), 0.2), 0, 0, 0);
  const rings = (ys: number[], m: THREE.Material) => tubeFrame(k, () => { for (const y of ys) {
    k.add(m, turned([[r + 0.0005, -0.014], [r + 0.008, -0.014], [r + 0.0095, -0.0125], [r + 0.0095, 0.0125], [r + 0.008, 0.014], [r + 0.0005, 0.014]], 64), 0, y, 0); for (const sx of [-1, 1]) k.add(m, rbox(0.018, 0.026, 0.024, 0.003), sx * (r + 0.011), y, 0);
    k.add(M.blackGloss, knurl(0.009, 0.016, 18), r + 0.012, y, 0.022, [H, 0, 0]); k.add(m, rbox(0.03, 0.026, 0.026, 0.003), 0, y, -r - 0.012); } });
  const lensCell = (R: number, y: number, dome = 0.12) => { const g = new THREE.SphereGeometry(R / Math.sin(dome * PI), 48, 12, 0, PI * 2, 0, dome * PI); g.translate(0, -(R / Math.sin(dome * PI)) * Math.cos(dome * PI), 0); k.add(M.glass, g, 0, y, 0, [0, 0, 0], [1, 0.35, 1]); };

  if (id === 'refractor') {
    front = L * 0.5 + 0.13; const back = -L * 0.5 + 0.09;
    tubeFrame(k, () => {
      k.add(M.white, turned([[r, back], [r, front - 0.15]], 72)); k.add(M.anod, turned([[r, back - 0.012], [r + 0.0015, back - 0.012], [r + 0.0015, back + 0.004], [r, back + 0.004]], 72));
      const d = r + 0.0085; k.add(M.anod, turned([[r, front - 0.158], [d - 0.002, front - 0.158], [d, front - 0.154], [d, front - 0.15]], 72)); k.add(M.white, turned([[d, front - 0.15], [d, front - 0.006]], 72)); k.add(M.anod, turned([[d, front - 0.006], [d + 0.001, front - 0.005], [d + 0.001, front - 0.001], [d, front], [d - 0.003, front], [d - 0.003, front - 0.09]], 72));
      k.add(M.flock, cyl(d - 0.003, r, 0.095, 64, true), 0, front - 0.05, 0); k.add(M.black, turned([[r + 0.003, front - 0.095], [0.041, front - 0.095], [0.041, front - 0.09]], 64)); lensCell(0.041, front - 0.094);
      // rack-and-pinion focuser
      k.add(M.black, turned([[0.031, back - 0.085], [0.034, back - 0.082], [0.034, back - 0.03], [r - 0.001, back - 0.012]], 64)); for (let i = 0; i < 6; i++) screw(k, M.steel, Math.cos(i * PI / 3) * 0.04, back - 0.0195, Math.sin(i * PI / 3) * 0.04, 0.0022, [PI, 0, 0]);
      k.add(M.black, rbox(0.05, 0.034, 0.026, 0.004), 0, back - 0.055, -0.036); k.add(M.steel, cyl(0.003, 0.003, 0.1, 12), 0, back - 0.055, -0.042, [0, 0, H]);
      for (const sx of [-1, 1]) { k.add(M.blackGloss, knurl(0.016, 0.014, 40), sx * 0.046, back - 0.055, -0.042, [0, 0, H]); k.add(M.anod, puck(0.0125, 0.004), sx * 0.054, back - 0.055, -0.042, [0, 0, H]); } k.add(M.anod, knurl(0.0095, 0.012, 28), 0.063, back - 0.055, -0.042, [0, 0, H]);
      k.add(M.chrome, turned([[0.0255, back - 0.125], [0.0255, back - 0.08]], 48)); k.add(M.black, turned([[0.016, back - 0.146], [0.029, back - 0.146], [0.03, back - 0.144], [0.03, back - 0.128], [0.0255, back - 0.125]], 48)); k.add(M.flock, turned([[0, back - 0.13], [0.0158, back - 0.13], [0.016, back - 0.146]], 32)); k.add(M.anod, puck(0.004, 0.012), 0.033, back - 0.137, 0, [0, 0, H]);
      along(k, decal('LARKSPUR 80', 0.13, 0.019, { color: '#8f2d20' }), r, front - 0.235, 0.12, 0.018, H - 0.2); along(k, decal('80 mm  f/7.5  ED doublet', 0.1, 0.01, { color: '#555', size: 0.55 }), r, front - 0.235, 0.1, 0.009, H - 0.62);
    });
    rings([-0.07, 0.07], M.black); dove(0.21, 0.044, M.anod); tubeFrame(k, () => k.add(M.black, rbox(0.014, 0.17, 0.012, 0.002), 0, 0, r + 0.013));
    finder = frame(-0.034, axis + 0.03, -(back + 0.02), 0, 0, 0.85); port = frame(0, axis, -(back - 0.146), H); front -= 0;
  } else if (id === 'newtonian' || id === 'dob') {
    const dob = id === 'dob', body = dob ? M.pearl : M.white, trim = M.black; front = L / 2; const back = -L / 2;
    tubeFrame(k, () => {
      k.add(body, turned([[r, back + 0.012], [r, front - 0.012]], 80)); k.add(M.flock, cyl(r - 0.002, r - 0.002, L - 0.02, 64, true));
      for (const [y, q] of [[front, 1], [back, -1]]) k.add(trim, turned(q > 0 ? [[r, y - 0.026], [r + 0.0035, y - 0.026], [r + 0.0035, y - 0.002], [r + 0.0015, y], [r - 0.006, y], [r - 0.006, y - 0.012]] : [[r - 0.006, y + 0.012], [r - 0.006, y], [r + 0.0015, y], [r + 0.0035, y + 0.002], [r + 0.0035, y + 0.026], [r, y + 0.026]], 80));
      // primary mirror in its cell, and three collimation knobs
      k.add(M.mirror, turned([[0, back + 0.056], [s.aperture / 2000, back + 0.06]], 64)); k.add(trim, turned([[0, back + 0.02], [r - 0.004, back + 0.02]], 48), 0, 0, 0); k.add(trim, turned([[r - 0.004, back + 0.012], [0, back + 0.012]], 48));
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; k.add(M.blackGloss, knurl(0.011, 0.018, 16), Math.cos(a) * r * 0.7, back + 0.002, Math.sin(a) * r * 0.7); k.add(M.steel, puck(0.006, 0.01), Math.cos(a + 0.4) * r * 0.7, back + 0.006, Math.sin(a + 0.4) * r * 0.7); }
      // secondary on a four-vane spider
      const sy = front - (dob ? 0.15 : 0.12), sr = s.aperture / 2000 * s.obstruction; k.at(0, sy, 0, [0, PI / 4, 0], () => { for (let i = 0; i < 2; i++) k.add(M.black, box(r * 2 - 0.004, 0.022, 0.0011), 0, 0.045, 0, [0, i * H, 0]); });
      k.add(M.black, puck(sr * 0.92, 0.035), 0, sy + 0.045, 0); const fo = 0.62; k.at(0, sy, 0, [0, fo, 0], () => { k.add(M.mirror, cyl(sr, sr, 0.004, 40), 0, 0, 0, [0, 0, -PI / 4], [1, 1, 1]); k.add(M.black, cyl(sr * 0.9, sr * 0.9, 0.05, 32), -0.012, 0.022, 0, [0, 0, 0]); });
      // two-speed Crayford at an easy viewing angle
      k.at(0, sy, 0, [0, fo - 0, 0], () => k.at(r, 0, 0, [0, 0, -H], () => {
        k.add(M.black, metricUV(rbox(0.075, 0.006, 0.085, 0.002), 0.1), 0, 0.004, 0); k.add(M.black, turned([[0.036, 0.002], [0.036, 0.012], [0.0315, 0.017], [0.0315, 0.045], [0.0285, 0.047]], 56)); k.add(M.chrome, turned([[0.0255, 0.04], [0.0255, 0.078]], 48)); k.add(M.black, turned([[0.0255, 0.076], [0.0305, 0.078], [0.0305, 0.094], [0.029, 0.096], [0.016, 0.096]], 48)); k.add(M.flock, turned([[0.016, 0.096], [0.016, 0.07], [0, 0.07]], 32));
        k.add(M.black, rbox(0.03, 0.026, 0.05, 0.003), -0.036, 0.031, 0); k.add(M.steel, cyl(0.003, 0.003, 0.1, 12), -0.04, 0.031, 0, [H, 0, 0]); for (const q of [-1, 1]) k.add(M.blackGloss, knurl(0.0155, 0.014, 38), -0.04, 0.031, q * 0.045, [H, 0, 0]); k.add(dob ? M.anodBlue : M.anod, knurl(0.0095, 0.012, 26), -0.04, 0.031, 0.06, [H, 0, 0]); k.add(M.steel, puck(0.004, 0.012), 0, 0.086, 0.034, [H, 0, 0]);
        for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) screw(k, M.steel, a * 0.03, 0.007, b * 0.036, 0.0025); }));
      if (dob) { along(k, decal('BIG TUB 8', 0.34, 0.062, { color: '#e8e4d8' }), r, -0.1, 0.34, 0.062, H - 0.05, true); along(k, decal('BIG TUB 8', 0.34, 0.062, { color: '#e8e4d8' }), r, -0.1, 0.34, 0.062, -H + 0.05); along(k, decal('203 mm  f/5.9', 0.16, 0.018, { color: '#a9b8c8', size: 0.6 }), r, -0.1, 0.16, 0.018, H - 0.45, true); }
      else { along(k, decal('HERON 150', 0.22, 0.036, { color: '#1c4a6e' }), r, -0.2, 0.2, 0.033, H - 0.3); along(k, decal('150 mm  f/5 Newtonian', 0.14, 0.014, { color: '#556', size: 0.6 }), r, -0.2, 0.14, 0.014, H - 0.7); }
    });
    const sy = front - (dob ? 0.15 : 0.12), fo = 0.62, dx = Math.cos(fo), up = -Math.sin(fo);
    // tube-frame (x, z) maps to the scope's (x, y): the focuser leaves the tube at this angle
    const out = new THREE.Vector3(dx, up, 0); port = new THREE.Object3D(); port.position.set(out.x * (r + 0.096), axis + out.y * (r + 0.096), -sy); port.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    finder = frame(Math.sin(-0.15) * (r + 0.002), axis + Math.cos(0.15) * (r + 0.002), -(sy - 0.1), 0, 0, 0.15);
    if (dob) { for (const sx of [-1, 1]) k.at(sx * (r + 0.001), axis, 0, [0, 0, sx * -H], () => { k.add(M.black, puck(0.062, 0.022, 0.003, 56), 0, 0.011, 0); k.add(M.steel, turned([[0.034, 0.022], [0.034, 0.023], [0, 0.023]], 40)); }); }
    else { rings([-0.13, 0.11], M.black); dove(0.3); }
  } else {
    const big = id === 'sct14', mak = id === 'mak', paint = mak ? M.green : big ? M.blackGloss : M.orange, trim = mak ? M.black : M.black; front = L / 2; const back = -L / 2, c = r + (big ? 0.007 : 0.005);
    tubeFrame(k, () => {
      k.add(paint, turned([[r, back + 0.05], [r, front - 0.04]], 96)); k.add(M.flock, cyl(r - 0.003, r - 0.003, L - 0.06, 64, true));
      k.add(trim, turned([[r, front - 0.044], [c, front - 0.042], [c, front - 0.004], [c - 0.003, front], [r - 0.006, front], [r - 0.009, front - 0.01]], 96)); const R = r - 0.008;
      // corrector plate, secondary, and the dark well behind it
      if (mak) { const g = new THREE.SphereGeometry(R / 0.5, 48, 14, 0, PI * 2, 0, PI / 6); g.scale(1, -1, 1); const p = g.index!; for (let i = 0; i < p.count; i += 3) { const a = p.getX(i); p.setX(i, p.getX(i + 1)); p.setX(i + 1, a); } g.computeVertexNormals(); g.translate(0, R / 0.5 * 0.866, 0); k.add(M.corrector, g, 0, front - 0.012, 0, [0, 0, 0], [1, 0.6, 1]); k.add(M.mirror, puck(R * 0.32, 0.002), 0, front - 0.036, 0); }
      else { k.add(M.corrector, turned([[R, front - 0.011], [0, front - 0.009]].reverse() as [number, number][], 72)); k.add(M.corrector, turned([[0, front - 0.009], [R, front - 0.011]].reverse() as [number, number][], 72)); k.add(M.black, puck(R * 0.36, 0.03, 0.003, 48), 0, front - 0.008, 0); k.add(big ? M.gold : M.steel, turned([[R * 0.3, front + 0.0075], [R * 0.22, front + 0.0085], [0, front + 0.0085]].reverse() as [number, number][], 48)); for (let i = 0; i < 3; i++) screw(k, M.steel, Math.cos(i * 2.094) * R * 0.27, front + 0.0065, Math.sin(i * 2.094) * R * 0.27, 0.003); }
      k.add(M.flock, turned([[0.018, back + 0.06], [0.022, front - 0.12]], 32)); k.add(M.mirror, turned([[0.024, back + 0.058], [R, back + 0.075]].reverse() as [number, number][], 72));
      // cast rear cell with the visual back and focus knob
      k.add(trim, turned([[0.045, back - 0.012], [r * 0.55, back - 0.006], [r - 0.006, back + 0.004], [c, back + 0.014], [c, back + 0.052], [r, back + 0.056]], 96)); k.add(trim, turned([[0.027, back - 0.026], [0.032, back - 0.026], [0.033, back - 0.024], [0.045, back - 0.012]], 56)); k.add(M.flock, turned([[0, back - 0.02], [0.0265, back - 0.02], [0.027, back - 0.026]], 32));
      k.add(M.black, turned([[0.0165, back - 0.05], [0.0245, back - 0.05], [0.026, back - 0.048], [0.026, back - 0.024]], 48)); k.add(M.flock, turned([[0, back - 0.036], [0.0163, back - 0.036], [0.0165, back - 0.05]], 32)); k.add(M.steel, puck(0.004, 0.014), 0.029, back - 0.04, 0, [0, 0, H]);
      const fx = r * 0.48; k.add(trim, puck(0.02, 0.014), fx, back - 0.008, -r * 0.2); k.add(M.rubber, knurl(big ? 0.019 : 0.015, 0.032, 26, 0.0016), fx, back - 0.028, -r * 0.2); for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.3; screw(k, M.steel, Math.cos(a) * (r - 0.012), back + 0.0035, Math.sin(a) * (r - 0.012), 0.003, [PI, 0, 0]); }
      if (big) { for (const q of [-1, 1]) { k.add(M.black, tube([[q * r * 0.72, back - 0.002, -0.06], [q * r * 0.76, back - 0.05, -0.045], [q * r * 0.76, back - 0.05, 0.045], [q * r * 0.72, back - 0.002, 0.06]], 0.008, 40, 10)); } for (let i = 0; i < 3; i++) for (let j = 0; j < 7; j++) k.add(M.flock, rbox(0.003, 0.02, 0.003, 0.001), Math.cos(i * 2.094 + 2.6 + j * 0.035) * (c + 0.0002), back + 0.033, Math.sin(i * 2.094 + 2.6 + j * 0.035) * (c + 0.0002), [0, -(i * 2.094 + 2.6 + j * 0.035), 0]); }
      const col = big ? '#e2b765' : mak ? '#d9d2b8' : '#fbf3e6', n = big ? 'MERIDIAN 14' : mak ? 'BURROW 127' : 'MERIDIAN 8', w = big ? 0.42 : mak ? 0.17 : 0.24, h = w * 0.17;
      const sub = big ? '356 mm  f/11' : mak ? '127 mm  f/11.8' : '203 mm  f/10'; along(k, decal(n, w, h, { color: col }), r, 0.01, w, h, H - 0.1); along(k, decal(n, w, h, { color: col }), r, 0.01, w, h, -H + 0.1, true); along(k, decal(sub, w * 0.5, h * 0.4, { color: col, size: 0.65 }), r, 0.01, w * 0.5, h * 0.4, H - 0.1 - h * 0.8 / r);
    });
    if (big) { dove(0.62, 0.075, M.steel); for (const q of [-1, 1]) { k.add(M.black, rbox(0.06, rail + 0.014, 0.05, 0.004), 0, rail * 0.7 + 0.008, q * 0.27); } } else { dove(L * 0.86, 0.044, mak ? M.steel : M.gold); for (const q of [-1, 1]) k.add(M.black, rbox(0.03, rail + 0.006, 0.026, 0.003), 0, rail * 0.55 + 0.006, q * L * 0.4); }
    finder = frame(-Math.sin(0.55) * (c + 0.001), axis + Math.cos(0.55) * (c + 0.001), -(back + 0.034), 0, 0, 0.55); port = frame(0, axis, -(back - 0.05), H);
  }
  // finder shoe
  { const q = new Kit(); q.add(M.black, rbox(0.03, 0.008, 0.052, 0.002), 0, 0.003, 0); for (const sx of [-1, 1]) q.add(M.black, rbox(0.006, 0.012, 0.052, 0.0015), sx * 0.015, 0.009, 0); q.add(M.steel, knurl(0.006, 0.012, 16), 0.024, 0.01, 0, [0, 0, H]); finder.add(q.build()); const seat = frame(0, 0.007, 0); finder.add(seat); (finder as any).seat = seat; }
  // dust cap
  const ck = new Kit(), cr = id === 'refractor' ? r + 0.0095 : id === 'newtonian' || id === 'dob' ? r + 0.004 : r + (id === 'sct14' ? 0.008 : 0.006);
  ck.at(0, 0, 0, [-H, 0, 0], () => { ck.add(M.plastic, turned([[cr, -0.02], [cr + 0.002, -0.02], [cr + 0.002, 0.004], [cr - 0.001, 0.007], [cr * 0.82, 0.007], [cr * 0.78, 0.0045], [cr * 0.2, 0.0045], [cr * 0.17, 0.012], [cr * 0.14, 0.013], [0, 0.013]], 72)); }); cap.add(ck.build()); cap.position.set(0, axis, -front);
  const fr = frame(0, axis, -front); group.add(k.build(), cap, finder, port, fr);
  return { group, cap, finder: (finder as any).seat, port, front: fr, axis };
}

export function buildMask(r: number) {
  const s = new THREE.Shape(); s.absarc(0, 0, r + 0.006, 0, PI * 2); const n = Math.max(7, Math.round(r / 0.011)), p = r * 0.92 / n, slot = (pts: [number, number][]) => { const h = new THREE.Path(); pts.forEach((q, i) => (i ? h.lineTo(...q) : h.moveTo(...q))); h.closePath(); s.holes.push(h); };
  const inside = (x: number, y: number) => Math.hypot(x, y) < r * 0.93;
  // right half: straight slots. Left half: two fans tilted each way.
  for (let i = -n + 1; i < n; i++) { const y = i * p, x1 = Math.sqrt(Math.max(0, (r * 0.92) ** 2 - (Math.abs(y) + p * 0.3) ** 2)); if (x1 > r * 0.12) slot([[r * 0.05, y - p * 0.27], [x1, y - p * 0.27], [x1, y + p * 0.27], [r * 0.05, y + p * 0.27]]); }
  for (const q of [-1, 1]) for (let i = 0; i < n * 1.4; i++) { const t = Math.tan(0.36), y0 = q * (r * 0.05 + i * p), end = (y: number) => { let x = -r * 0.05; while (inside(x - 0.001, y + q * (-x) * t * 1)) x -= 0.001; return x; }; const x1 = end(y0 + q * p * 0.5); if (!inside(-r * 0.05, y0 + q * p * 0.55) || x1 > -r * 0.12) continue; const a: [number, number][] = [[-r * 0.05, y0], [x1, y0 - q * x1 * t], [x1, y0 - q * x1 * t + q * p * 0.54], [-r * 0.05, y0 + q * p * 0.54]]; slot(a); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false, curveSegments: 72 }), k = new Kit(); k.add(mats().plastic, g, 0, 0, -0.003); k.add(mats().plastic, turned([[r + 0.004, 0], [r + 0.006, 0], [r + 0.006, 0.014], [r + 0.004, 0.014]], 64), 0, 0, -0.003, [H, 0, 0]); return k.build();
}

export interface FinderModel { group: THREE.Group; eye: THREE.Object3D }
export function buildFinder(id: FinderId): FinderModel {
  const M = mats(), k = new Kit(); let eye: THREE.Object3D; k.add(M.black, extrude([[-0.012, 0], [0.012, 0], [0.009, 0.007], [-0.009, 0.007]], 0.05, 0.0008));
  if (id === 'redDot') {
    k.add(M.black, rbox(0.012, 0.03, 0.03, 0.002), 0, 0.02, 0); k.add(M.black, rbox(0.03, 0.02, 0.1, 0.005), 0, 0.042, 0.005); k.add(M.black, turned([[0.0165, -0.006], [0.02, -0.006], [0.02, 0.006], [0.0165, 0.006]], 40), 0, 0.066, -0.04, [H, 0, 0]); k.add(M.black, turned([[0.0165, 0.006], [0.0165, -0.006]], 40), 0, 0.066, -0.04, [H, 0, 0]);
    k.add(M.corrector, new THREE.CircleGeometry(0.0165, 32), 0, 0.066, -0.04, [0.12, 0, 0]); k.add(M.redGlow, new THREE.SphereGeometry(0.0016, 10, 8), 0, 0.055, 0.035); k.add(M.blackGloss, knurl(0.008, 0.007, 20), 0.018, 0.042, 0.02, [0, 0, H]); k.add(M.blackGloss, knurl(0.006, 0.008, 16), 0, 0.03, 0.05); eye = frame(0, 0.066, 0.16);
  } else if (id === 'bullseye') {
    k.add(M.black, rbox(0.046, 0.05, 0.155, 0.006), 0, 0.034, 0); k.add(M.black, rbox(0.046, 0.012, 0.05, 0.004), 0, 0.064, 0.045); k.add(M.corrector, new THREE.PlaneGeometry(0.044, 0.062), 0, 0.083, -0.045, [-PI / 4, 0, 0]); for (const q of [-1, 1]) k.add(M.black, rbox(0.003, 0.05, 0.006, 0.001), q * 0.0235, 0.082, -0.045, [-PI / 4, 0, 0]);
    k.add(M.glass, new THREE.CircleGeometry(0.018, 32).rotateX(-H), 0, 0.0595, -0.03); k.add(M.redGlow, box(0.02, 0.0006, 0.0014), 0, 0.0598, -0.03); for (const q of [-1, 0, 1]) k.add(M.blackGloss, knurl(0.0055, 0.008, 16), q * 0.013, 0.034, 0.081, [H, 0, 0]); eye = frame(0, 0.085, 0.17);
  } else {
    k.add(M.black, rbox(0.014, 0.034, 0.04, 0.003), 0, 0.022, 0); const y = 0.073; for (const z of [-0.035, 0.035]) { k.add(M.black, turned([[0.03, -0.005], [0.0345, -0.005], [0.0345, 0.005], [0.03, 0.005]], 48), 0, y, z, [H, 0, 0]); k.add(M.black, turned([[0.03, 0.005], [0.03, -0.005]], 48), 0, y, z, [H, 0, 0]); } k.add(M.black, rbox(0.018, 0.007, 0.08, 0.002), 0, 0.038, 0);
    for (let i = 0; i < 3; i++) { const a = H + i * 2.094; k.add(M.steel, cyl(0.0022, 0.0022, 0.03, 10), Math.cos(a) * 0.034, y + Math.sin(a) * 0.034, 0.035, [0, 0, a - H]); k.add(M.gold, knurl(0.0055, 0.008, 16), Math.cos(a) * 0.05, y + Math.sin(a) * 0.05, 0.035, [0, 0, a - H]); }
    k.at(0, y, 0, [-H, 0, 0], () => { k.add(M.white, turned([[0.021, -0.07], [0.021, 0.035], [0.0285, 0.06], [0.0285, 0.095]], 48)); k.add(M.black, turned([[0.0285, 0.095], [0.0305, 0.096], [0.0305, 0.128], [0.0285, 0.13], [0.0265, 0.128], [0.0265, 0.1]], 48)); k.add(M.glass, new THREE.SphereGeometry(0.07, 32, 8, 0, PI * 2, 0, 0.386), 0, 0.037, 0); k.add(M.black, turned([[0.0145, -0.112], [0.017, -0.112], [0.018, -0.108], [0.018, -0.08], [0.0225, -0.078], [0.0225, -0.06], [0.021, -0.058]], 40)); k.add(M.glass, new THREE.CircleGeometry(0.0143, 32).rotateX(H), 0, -0.106, 0); });
    eye = frame(0, y, 0.14);
  }
  const group = k.build(); group.add(eye); return { group, eye };
}

export function buildDiagonal() {
  const M = mats(), k = new Kit(); k.add(M.chrome, turned([[0.0155, -0.028], [0.0158, -0.027], [0.0158, 0.002]], 40)); k.add(M.black, turned([[0.0158, 0], [0.021, 0.001], [0.021, 0.008]], 40));
  k.at(0, 0.031, 0, [0, 0, 0], () => { k.add(M.black, extrude([[-0.024, -0.023], [0.024, -0.023], [0.024, 0.0], [0.003, 0.023], [-0.024, 0.023]], 0.044, 0.003), 0, 0, 0, [0, H, 0]); k.add(M.steel, rbox(0.03, 0.036, 0.003, 0.001), 0, 0.014, 0.0146, [-0.83, 0, 0]); });
  k.at(0, 0.031, -0.022, [-H, 0, 0], () => { k.add(M.black, turned([[0.021, 0], [0.021, 0.024], [0.0195, 0.026], [0.016, 0.026]], 40)); k.add(M.flock, turned([[0.016, 0.026], [0.016, 0.01], [0, 0.01]], 32)); k.add(M.anod, puck(0.004, 0.012), 0.024, 0.018, 0, [0, 0, H]); });
  const group = k.build(), out = frame(0, 0.031, -0.048, -H); group.add(out); return { group, out };
}
export function buildBarlow() {
  const M = mats(), k = new Kit(); k.add(M.chrome, turned([[0.0155, -0.03], [0.0158, -0.029], [0.0158, 0]], 40)); k.add(M.black, turned([[0.0158, 0], [0.02, 0.001], [0.02, 0.052], [0.019, 0.054], [0.016, 0.054]], 40)); k.add(M.anodBlue, turned([[0.0202, 0.012], [0.0205, 0.0125], [0.0205, 0.0175], [0.0202, 0.018]], 40)); k.add(M.flock, turned([[0.016, 0.054], [0.016, 0.03], [0, 0.03]], 32)); k.add(M.steel, puck(0.004, 0.012), 0.023, 0.044, 0, [0, 0, H]);
  k.add(decal('2x', 0.03, 0.018, { color: '#eee', size: 0.8 }), wrap(0.02, 0.018, 0.03, 0), 0, 0.034, 0); const group = k.build(), out = frame(0, 0.054, 0); group.add(out); return { group, out };
}
export function buildEyepiece(id: EyepieceId) {
  const M = mats(), e = EYEPIECES[id], k = new Kit(), r = e.r, h = e.h, big = id === 'e40'; const band = new THREE.MeshPhysicalMaterial({ color: e.band, roughness: 0.35, metalness: 0.7 }), nr = 0.0158;
  k.add(M.chrome, turned([[0, -0.027], [nr - 0.002, -0.027], [nr, -0.026], [nr, -0.012], [nr - 0.0007, -0.011], [nr - 0.0007, -0.007], [nr, -0.006], [nr, 0]], 48)); k.add(M.glass, new THREE.CircleGeometry(nr - 0.003, 32).rotateX(H), 0, -0.0272, 0);
  k.add(M.blackGloss, turned([[nr, 0], [r * 0.9, 0.001], [r, 0.004], [r, h * 0.16]], 56)); k.add(band, turned([[r, h * 0.16], [r + 0.0006, h * 0.165], [r + 0.0006, h * 0.23], [r, h * 0.235]], 56)); k.add(M.blackGloss, turned([[r, h * 0.235], [r, h * 0.5]], 56)); k.add(M.rubber, knurl(r + 0.0012, h * 0.2, Math.round(r * 1900), 0.001), 0, h * 0.62, 0);
  k.add(M.black, turned([[r, h * 0.72], [r - 0.0005, h * 0.78], [r * 0.93, h * 0.82]], 56)); k.add(M.rubber, turned([[r * 0.93, h * 0.82], [r * 0.95, h * 0.84], [r * 0.97, h * 0.99], [r * 0.93, h], [r * 0.86, h], [r * 0.7, h * 0.88]], 56)); k.add(M.glass, new THREE.SphereGeometry(r * 1.4, 32, 8, 0, PI * 2, 0, 0.52), 0, h * 0.885 - r * 1.4 * 0.868, 0);
  k.add(decal(`${e.f}mm`, 0.05, 0.02, { color: '#f2f0ea', size: 0.75, sub: undefined }), wrap(r, h * 0.2, r * 1.5, 0), 0, h * 0.37, 0); k.add(decal(`${e.afov}°`, 0.04, 0.02, { color: '#c9c7c0', size: 0.7 }), wrap(r, h * 0.17, r * 1.3, PI), 0, h * 0.37, 0); void big;
  const group = k.build(), eye = frame(0, h + 0.012, 0); group.add(eye); return { group, eye };
}
export function buildFilter(id: string) {
  const M = mats(), k = new Kit(), g = new THREE.MeshPhysicalMaterial({ color: id === 'moonFilter' ? 0x20242a : 0x3a1420, roughness: 0.02, metalness: 0.3, iridescence: id === 'moonFilter' ? 0 : 1, iridescenceIOR: 2, clearcoat: 1 });
  k.add(M.black, turned([[0.0125, 0], [0.0155, 0], [0.0155, 0.006], [0.0148, 0.007], [0.0148, 0.0095], [0.0125, 0.0095]], 48)); k.add(g, puck(0.0126, 0.002), 0, 0.005, 0); return k.build();
}
export function buildWeight(kg: number) {
  const M = mats(), k = new Kit(), r = kg === 5 ? 0.062 : 0.088, t = kg === 5 ? 0.05 : 0.07, b = kg === 5 ? 0.0105 : 0.0165; // axis along Y
  k.add(kg === 5 ? M.iron : M.black, turned([[b, -t / 2], [r - 0.008, -t / 2], [r - 0.002, -t / 2 + 0.003], [r, -t / 2 + 0.008], [r, t / 2 - 0.008], [r - 0.002, t / 2 - 0.003], [r - 0.008, t / 2], [b, t / 2]], 72)); k.add(M.flock, turned([[b, t / 2], [b, -t / 2]], 32)); k.add(M.steel, cyl(0.005, 0.005, 0.03, 12), r + 0.008, 0, 0, [0, 0, H]); k.add(M.blackGloss, knurl(0.012, 0.016, 18), r + 0.026, 0, 0, [0, 0, H]);
  k.add(decal(`${kg} kg`, 0.08, 0.03, { color: '#d8d8d8', size: 0.8 }), wrap(r, t * 0.55, r * 1.1, 0), 0, 0, 0); return k.build();
}

/** The glass of a round spirit level: a shallow dome over green liquid, two rings printed on it, and an air bubble pressed up against the inside. */
function vial(br: number, bub: THREE.Object3D, bz: number) {
  const u = { value: new THREE.Vector2() }, m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }), dome: THREE.Vector2[] = []; for (let i = 0; i <= 14; i++) { const r = i / 14; dome.push(new THREE.Vector2(Math.max(1e-5, r * br), 0.0017 * (1 - r * r))); }
  m.onBeforeCompile = (s) => { traced(s); s.uniforms.uBub = u; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvDisc = position.xz/${br.toFixed(5)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc; uniform vec2 uBub; float vGlint = 0.0; vec3 vLiquid = vec3(0.0);').replace('#include <color_fragment>', `
      float vr = length(vDisc), px = fwidth(vr)+1e-4; vec2 q = (vDisc-uBub)/0.33; float d = length(q), aa = fwidth(d)+1e-4, inB = 1.0-smoothstep(1.0-aa,1.0+aa,d); vec2 n = q/max(d,1e-3);
      // liquid: deeper and darker towards the wall, with light gathering on the side away from the lamp
      vec3 liq = mix(vec3(0.47,0.66,0.05), vec3(0.13,0.25,0.012), smoothstep(0.45,1.0,vr)); liq *= 0.82+0.3*smoothstep(-0.7,0.9,vDisc.y);
      liq *= 1.0-0.34*(1.0-smoothstep(0.7,1.25,length((vDisc-uBub-vec2(0.05,0.075))/0.33)))*(1.0-inB); // the bubble's shadow on the floor of the vial
      // air: you see the floor through it, slightly shrunk and paler, inside a dark bent rim
      vec3 air = mix(vec3(0.60,0.76,0.24), vec3(0.44,0.60,0.10), smoothstep(0.0,0.8,d)); air *= 1.0-0.82*smoothstep(0.70,0.93,d); air += vec3(0.75,0.88,0.42)*exp(-pow((d-0.80)/0.075,2.0))*pow(max(0.0,dot(n,vec2(0.45,0.89))),2.0);
      diffuseColor.rgb = mix(liq, air, inB); vGlint = inB*(exp(-dot(q+vec2(0.34,0.40),q+vec2(0.34,0.40))/0.012)+0.35*exp(-dot(q+vec2(0.12,0.56),q+vec2(0.12,0.56))/0.006));
      float ring = max(1.0-smoothstep(0.016,0.016+px,abs(vr-0.40)), 1.0-smoothstep(0.011,0.011+px,abs(vr-0.70))); diffuseColor.rgb *= 1.0-0.93*ring; vLiquid = diffuseColor.rgb;`)
      .replace('#include <opaque_fragment>', 'outgoingLight += vLiquid*0.012+vGlint*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*1.6;\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'vial' + br; const g = new THREE.Mesh(new THREE.LatheGeometry(dome.reverse(), 48), m); g.receiveShadow = true; g.onBeforeRender = () => { u.value.set(bub.position.x / br, (bub.position.z - bz) / br); }; return g;
}
/** The latitude scale on the side of an equatorial mount, in degrees up from level. A red pointer on the tilting part shows the setting. */
function latitudeScale(z: number) {
  const t = canvasTex(1024, 1024, (c) => { c.fillStyle = '#101113'; c.fillRect(0, 0, 1024, 1024); c.translate(512, 512); c.strokeStyle = c.fillStyle = '#ece9df'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; for (const r of [497]) { c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, 0); c.stroke(); } for (let d = 0; d <= 90; d++) { const a = d * Math.PI / 180, C = Math.cos(a), S = -Math.sin(a), l = d % 10 ? d % 5 ? 26 : 44 : 60; c.lineWidth = d % 5 ? 2.5 : 5; c.beginPath(); c.moveTo(C * 497, S * 497); c.lineTo(C * (497 - l), S * (497 - l)); c.stroke(); if (d % 10 === 0 && d > 0 && d < 90) { c.save(); c.translate(C * 388, S * 388); c.font = '700 50px "B612"'; c.fillText(String(d), 0, 0); c.restore(); } } });
  return { m: new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.5 }), g: new THREE.CircleGeometry(0.088 * z, 64, 0, Math.PI / 2).rotateY(H) };
}
export interface BaseModel { group: THREE.Group; top: THREE.Object3D; bubble?: THREE.Object3D; bubbleR?: number; view?: THREE.Object3D }
export function buildTripod(heavy: boolean): BaseModel {
  const M = mats(), k = new Kit(), top = heavy ? 0.78 : 0.82, R = heavy ? 0.62 : 0.54, lr = heavy ? 0.034 : 0.0255, hub = heavy ? 0.13 : 0.1, plate = heavy ? 0.022 : 0.016;
  k.add(M.black, turned([[0.02, top - plate], [hub, top - plate], [hub + 0.004, top - plate + 0.004], [hub + 0.004, top - 0.003], [hub + 0.001, top], [0, top]], 72)); for (let i = 0; i < 3; i++) { const a = H + i * 2.094 + PI; screw(k, M.steel, Math.cos(a) * hub * 0.8, top, Math.sin(a) * hub * 0.8, 0.005); }
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = -H + i * 2.094, cx = Math.cos(a), cz = Math.sin(a); c0.set(cx * hub * 0.86, top - 0.045, cz * hub * 0.86); c1.set(cx * R, 0.03, cz * R); const d = c1.clone().sub(c0), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()), e = new THREE.Euler().setFromQuaternion(q), rot: [number, number, number] = [e.x, e.y, e.z];
    k.at(cx * hub * 0.86, top - 0.045, cz * hub * 0.86, [0, -a, 0], () => { k.add(M.black, rbox(0.05, 0.07, 0.085, 0.008), 0, 0, 0); for (const s of [-1, 1]) k.add(M.steel, puck(0.012, 0.006), 0, 0, s * 0.045, [H, 0, 0]); });
    k.at(c0.x, c0.y, c0.z, rot, () => {
      const u = len * 0.56; k.add(M.steel, cyl(lr, lr, u, 40), 0, u / 2, 0); k.add(M.black, turned([[lr, -0.02], [lr + 0.005, -0.018], [lr + 0.005, 0.03], [lr, 0.034]], 40), 0, 0, 0); k.add(M.black, turned([[lr * 0.8, u - 0.035], [lr + 0.006, u - 0.035], [lr + 0.007, u - 0.03], [lr + 0.007, u + 0.022], [lr * 0.8, u + 0.028]], 40)); k.add(M.steel, cyl(0.004, 0.004, 0.03, 10), 0, u - 0.004, lr + 0.018, [H, 0, 0]); k.add(M.blackGloss, knurl(0.013, 0.014, 16), 0, u - 0.004, lr + 0.034, [H, 0, 0]);
      k.add(M.chrome, cyl(lr * 0.8, lr * 0.8, len - u, 36), 0, (len + u) / 2 - 0.004, 0); k.add(M.rubber, turned([[lr * 0.8, len - 0.05], [lr + 0.004, len - 0.045], [lr + 0.004, len + 0.008], [lr * 0.5, len + 0.02], [0, len + 0.02]], 32)); for (let j = 0; j < 8; j++) k.add(M.blackGloss, box(0.004, 0.0012, 0.001), 0, u + 0.05 + j * 0.02, lr * 0.8); });
    // spreader arm up to the eyepiece tray
    const t = 0.52, px = c0.x + (c1.x - c0.x) * t, py = c0.y + (c1.y - c0.y) * t, pz = c0.z + (c1.z - c0.z) * t, inr = 0.075, l2 = Math.hypot(px - cx * inr, pz - cz * inr); k.add(M.black, rbox(l2, 0.014, 0.02, 0.003), (px + cx * inr) / 2, py, (pz + cz * inr) / 2, [0, -a, 0]);
  }
  const ty = top - 0.045 + (0.03 - (top - 0.045)) * 0.52; k.add(M.black, turned([[0, ty + 0.004], [0.13, ty + 0.004], [0.136, ty + 0.008], [0.136, ty + 0.02], [0.133, ty + 0.02], [0.133, ty + 0.01], [0, ty + 0.01]], 60)); k.add(M.steel, cyl(0.006, 0.006, top - ty, 14), 0, (top + ty) / 2, 0); k.add(M.blackGloss, knurl(0.028, 0.02, 14, 0.003), 0, ty - 0.012, 0);
  // north marker, and a bullseye bubble on a lip facing the observer
  k.add(M.steel, cyl(0.006, 0.006, 0.022, 16), 0, top + 0.004, -hub * 0.86); k.add(decal('N', 0.02, 0.02, { color: '#fff', size: 0.9 }), new THREE.PlaneGeometry(0.018, 0.018).rotateX(-H), 0, top + 0.0006, -hub * 0.62);
  const bz = hub + 0.028, br = 0.017; k.add(M.black, rbox(0.052, plate, 0.075, 0.006), 0, top - plate / 2, bz - 0.012); k.add(M.steel, turned([[br, 0], [br + 0.006, 0], [br + 0.006, 0.009], [br + 0.004, 0.011], [br, 0.011]], 48), 0, top, bz); for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.5236; k.add(M.blackGloss, puck(0.0021, 0.0022, 0.0005, 6), Math.cos(a) * (br + 0.0037), top + 0.0108, bz + Math.sin(a) * (br + 0.0037)); }
  const group = k.build(), t = frame(0, top, 0), bub = new THREE.Object3D(), glass = vial(br, bub, bz); glass.position.set(0, top + 0.0086, bz); group.add(glass); bub.position.set(0, top + 0.0092, bz); const v = frame(0, top + 0.14, bz + 0.05); v.lookAt(0, top, bz); group.add(t, bub, v); return { group, top: t, bubble: bub, bubbleR: br - 0.006, view: v };
}

export interface HeadModel { group: THREE.Group; az: THREE.Object3D; alt: THREE.Object3D; ra: THREE.Object3D; dec: THREE.Object3D; saddle: THREE.Object3D; bar?: THREE.Object3D; stop?: THREE.Object3D; polar?: THREE.Object3D; knob?: THREE.Object3D; screws: THREE.Object3D[] }
/** The round plate that sits on the tripod, and the four hand screws that hold it down. Each one is raised until you turn it down. */
export const SCREW_UP = 0.013, SCREW_TURNS = 4;
function flange(g: THREE.Group, z: number, edge: number) {
  const M = mats(), k = new Kit(), R = Math.min(0.098 * z, edge), at = 0.087 * z, s = z > 1 ? 1.3 : 1, out: THREE.Object3D[] = [];
  k.add(M.black, turned([[0.05 * z, 0], [R - 0.001, 0], [R, 0.001], [R, 0.006], [R - 0.0015, 0.0075], [0.05 * z, 0.0075]], 72));
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * H, x = Math.cos(a) * at, y = Math.sin(a) * at, o = new THREE.Group(), b = new Kit(); k.add(M.steel, puck(0.0075 * s, 0.0016, 0.0004, 28), x, 0.0083, y);
    b.add(M.chrome, cyl(0.0032 * s, 0.0032 * s, 0.026, 16), 0, -0.003, 0); for (let j = 0; j < 7; j++) b.add(M.steel, cyl(0.0036 * s, 0.0036 * s, 0.0007, 16), 0, -0.014 + j * 0.002, 0); b.add(M.steel, puck(0.0065 * s, 0.002, 0.0004, 24), 0, 0.0105, 0); b.add(M.blackGloss, knurl(0.0095 * s, 0.012, 14, 0.0014), 0, 0.0175, 0); b.add(M.steel, puck(0.0042 * s, 0.0012, 0.0004, 20), 0, 0.0238, 0); b.add(M.white, box(0.0012, 0.0004, 0.0055 * s), 0, 0.0246, 0.003 * s);
    o.add(b.build()); o.position.set(x, SCREW_UP, y); g.add(o); out.push(o); }
  g.add(k.build()); return out;
}
/** German equatorial: `alt` tips the polar axis (local +Y), `ra` turns about it, `dec` turns about local +X, the tube rides at +X and weights at -X. */
/** The hand controller's socket on an equatorial mount, before scaling. */
export const PORT = { x: 0.03, y: 0.0125, z: 0.062 };
export function buildEq(heavy: boolean, saddleX: number, lat: number): HeadModel {
  const M = mats(), g = new THREE.Group(), z = heavy ? 1.42 : 1, body = heavy ? M.cream : M.cream, az = new THREE.Group(), alt = new THREE.Group(), ra = new THREE.Group(), dec = new THREE.Group(); const hy = 0.17 * z; // height of the altitude hinge
  const kb = new Kit(); kb.add(M.black, turned([[0, 0], [0.062 * z, 0], [0.064 * z, 0.003], [0.064 * z, 0.022 * z], [0.056 * z, 0.03 * z], [0, 0.03 * z]], 64)); 
  for (const s of [-1, 1]) { kb.add(body, extrude([[-0.058, 0.028], [0.058, 0.028], [0.05, 0.1], [0.026, 0.198], [0.012, 0.21], [-0.012, 0.21], [-0.026, 0.198], [-0.05, 0.1]].map(([a, b]) => [a * z, b * z] as [number, number]), 0.018 * z, 0.003), s * 0.052 * z, 0, 0, [0, H, 0]); kb.add(M.steel, puck(0.016 * z, 0.01, 0.002), s * 0.064 * z, hy, 0, [0, 0, H]); kb.add(M.blackGloss, knurl(0.011 * z, 0.01, 6, 0.002), s * 0.071 * z, hy, 0, [0, 0, H]);
    // azimuth bolts push on the peg, altitude bolts tip the head
    kb.add(M.steel, cyl(0.0045 * z, 0.0045 * z, 0.07 * z, 12), s * 0.045 * z, 0.045 * z, -0.066 * z, [0, 0, H]); kb.add(M.blackGloss, knurl(0.013 * z, 0.018 * z, 14, 0.0018), s * 0.088 * z, 0.045 * z, -0.066 * z, [0, 0, H]); }
  kb.add(body, rbox(0.09 * z, 0.05 * z, 0.045 * z, 0.006), 0, 0.045 * z, -0.045 * z); for (const s of [-1, 1]) { kb.add(M.steel, cyl(0.005 * z, 0.005 * z, 0.09 * z, 12), 0, 0.085 * z, s * 0.075 * z, [s * 0.75, 0, 0]); kb.add(M.blackGloss, tube([[-0.024 * z, 0.057 * z, s * 0.104 * z], [0, 0.0535 * z, s * 0.106 * z], [0.024 * z, 0.057 * z, s * 0.104 * z]], 0.006 * z, 12, 10)); }
  { const L = latitudeScale(z); kb.add(L.m, L.g, 0.0665 * z, hy, 0); kb.add(M.black, new THREE.CylinderGeometry(0.0885 * z, 0.0885 * z, 0.004 * z, 48, 1, false, 0, H).rotateZ(-H).rotateX(Math.PI), 0.0643 * z, hy, 0); }
  kb.add(M.blackGloss, rbox(0.018, 0.013, 0.012, 0.002), PORT.x * z, PORT.y * z, (PORT.z - 0.004) * z); kb.add(M.gold, rbox(0.011, 0.007, 0.0006, 0.0002), PORT.x * z, PORT.y * z, (PORT.z + 0.0021) * z); // the hand controller plugs in here
  kb.add(M.bubble, puck(0.007, 0.004), 0.03 * z, 0.073 * z, -0.045 * z); az.add(kb.build());
  // polar housing
  const ka = new Kit(); ka.add(body, turned([[0.03, -0.11], [0.04, -0.108], [0.043, -0.1], [0.043, 0.012], [0.052, 0.02], [0.052, 0.05], [0.05, 0.053], [0, 0.053]].map(([a, b]) => [a * z, b * z] as [number, number]), 64)); ka.add(M.black, turned([[0.024, -0.135], [0.029, -0.135], [0.03, -0.132], [0.03, -0.11]].map(([a, b]) => [a * z, b * z] as [number, number]), 48)); ka.add(M.glass, new THREE.CircleGeometry(0.022 * z, 32).rotateX(H), 0, -0.128 * z, 0); ka.add(M.anod, turned([[0.0305, -0.128], [0.0312, -0.127], [0.0312, -0.123], [0.0305, -0.122]].map(([a, b]) => [a * z, b * z] as [number, number]), 48));
  ka.add(body, rbox(0.082 * z, 0.05 * z, 0.05 * z, 0.006), 0, -0.02 * z, 0); ka.add(M.black, rbox(0.055 * z, 0.09 * z, 0.05 * z, 0.006), 0, -0.02 * z, -0.058 * z); // motor box
  ka.add(decal('RA', 0.03, 0.015, { color: '#333', size: 0.8 }), new THREE.PlaneGeometry(0.03, 0.015), 0, 0.0, 0.0432 * z); ka.add(M.redGlow2, extrude([[-0.0022, 0.012], [0.0022, 0.012], [0.0016, 0.05], [0.0006, 0.058], [0.0005, 0.079], [-0.0005, 0.079], [-0.0006, 0.058], [-0.0016, 0.05]].map(([a, b]) => [a * z, b * z] as [number, number]), 0.0016, 0.0002), 0.0692 * z, 0, 0, [0, H, 0]); alt.add(ka.build()); alt.position.y = hy; alt.rotation.x = -(H - lat);
  const polar = frame(0, -0.17 * z, 0); alt.add(polar);
  const circle = (n: string) => { const t = canvasTex(2048, 64, (c) => { c.fillStyle = '#141517'; c.fillRect(0, 0, 2048, 64); c.fillStyle = c.strokeStyle = '#e8e8e8'; c.font = '700 26px "B612 Mono"'; c.textAlign = 'center'; for (let i = 0; i < 144; i++) { const x = i / 144 * 2048; c.fillRect(x, 0, 2, i % 6 ? 12 : 22); if (i % 6 === 0) c.fillText(n === 'ra' ? String(i / 6) : String(Math.abs(90 - Math.abs(i * 2.5 - 180)) | 0), x + 1, 52); } }); return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.45 }); };
  // RA axis head and declination housing
  const kr = new Kit(), P = (a: [number, number][]) => a.map(([p, q]) => [p * z, q * z] as [number, number]); const dy = 0.108 * z;
  kr.add(circle('ra'), cyl(0.0525 * z, 0.0525 * z, 0.014 * z, 72, true), 0, 0.063 * z, 0); kr.add(M.black, turned(P([[0.0525, 0.056], [0.05, 0.055], [0, 0.055]]).reverse(), 48)); kr.add(body, turned(P([[0.052, 0.07], [0.052, 0.076], [0.04, 0.088], [0.0, 0.088]]), 64)); kr.add(body, rbox(0.082 * z, 0.05 * z, 0.08 * z, 0.01), 0, 0.09 * z, 0);
  const endX = saddleX - 0.036 * z; kr.at(0, dy, 0, [0, 0, -H], () => { kr.add(body, turned([[0.03 * z, -0.075 * z], [0.038 * z, -0.07 * z], [0.038 * z, endX - 0.022 * z], [0.046 * z, endX - 0.016 * z], [0.046 * z, endX - 0.002]], 64)); kr.add(M.black, turned(P([[0.012, -0.088], [0.028, -0.086], [0.03, -0.075]]), 48)); });
  kr.add(M.black, rbox(0.075 * z, 0.05 * z, 0.05 * z, 0.006), 0.02 * z, dy, 0.052 * z); kr.at(-0.02 * z, 0.08 * z, 0.05 * z, [0.5, 0, 0.4], () => { kr.add(M.steel, cyl(0.004 * z, 0.005 * z, 0.045 * z, 12), 0, 0.02 * z, 0); kr.add(M.rubber, new THREE.CapsuleGeometry(0.007 * z, 0.012 * z, 6, 14), 0, 0.045 * z, 0); });
  const barL = heavy ? 0.62 : 0.46, barR = heavy ? 0.016 : 0.01; kr.at(0, dy, 0, [0, 0, H], () => { kr.add(M.chrome, cyl(barR, barR, barL, 32), 0, barL / 2 + 0.06 * z, 0); for (let i = 2; i * 0.05 < barL + 0.05 * z; i++) kr.add(M.black, cyl(barR + 0.0003, barR + 0.0003, i % 2 ? 0.0012 : 0.003, 32, true), 0, i * 0.05, 0); });
  ra.add(kr.build()); const bar = frame(0, dy, 0, 0, 0, H); ra.add(bar); const ks = new Kit(); ks.add(M.blackGloss, knurl(barR + 0.007, 0.018, 18)); const stop = ks.build(); stop.position.y = barL + 0.06 * z + 0.004; stop.userData.y = stop.position.y; bar.add(stop); alt.add(ra);
  const kd = new Kit(); kd.at(0, 0, 0, [0, 0, -H], () => { kd.add(circle('dec'), cyl(0.0465 * z, 0.0465 * z, 0.012 * z, 72, true), 0, endX + 0.006 * z, 0); kd.add(M.black, turned([[0, endX + 0.012 * z], [0.0465 * z, endX + 0.012 * z]].reverse() as [number, number][], 48)); });
  // The saddle is a long clamp that the bar under the tube slides into, so it runs the same way as the tube: along the polar axis at rest.
  const sw = heavy ? 0.1 : 0.062, sl = heavy ? 0.24 : 0.13; kd.at(saddleX, 0, 0, [0, 0, -H], () => { kd.add(M.black, rbox(sl, 0.014 * z, sw + 0.016, 0.003), 0, -0.012 * z, 0); for (const s of [-1, 1]) kd.add(s > 0 ? M.anod : M.black, rbox(sl, 0.016 * z, 0.012, 0.002), 0, 0.004, s * (sw / 2 + 0.001)); for (const q of heavy ? [-0.08, 0.08] : [-0.035, 0.035]) { kd.add(M.steel, cyl(0.004, 0.004, 0.02, 10), q, 0.002, sw / 2 + 0.015, [H, 0, 0]); kd.add(M.blackGloss, knurl(0.011 * (heavy ? 1.3 : 1), 0.016, 14, 0.0016), q, 0.002, sw / 2 + 0.03, [H, 0, 0]); } });
  // the saddle's long axis follows the tube, which lies along local Y here
  const dm = kd.build(); dec.add(dm); dm.children.forEach(() => 0); dec.position.y = dy; ra.add(dec);
  const saddle = new THREE.Object3D(); saddle.position.set(saddleX, 0, 0); saddle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0))); dec.add(saddle);
  az.add(alt); g.add(az); return { group: g, az, alt, ra, dec, saddle, bar, stop, polar, screws: flange(g, z, heavy ? 0.133 : 0.103) };
}
/** Rockers for the two simple mounts: `ra` turns about vertical, `dec` tips about +X. */
export function buildAltaz(): HeadModel {
  const M = mats(), g = new THREE.Group(), az = new THREE.Group(), alt = new THREE.Group(), ra = new THREE.Group(), dec = new THREE.Group(), k0 = new Kit(), k1 = new Kit(), k2 = new Kit(), h = 0.27;
  k0.add(M.black, turned([[0, 0], [0.056, 0], [0.058, 0.003], [0.058, 0.02], [0.05, 0.026], [0.042, 0.05], [0, 0.05]], 64)); k0.add(M.anodBlue, turned([[0.0425, 0.046], [0.044, 0.047], [0.044, 0.053], [0.0425, 0.054]], 56)); alt.add(k0.build());
  k1.add(M.grey, turned([[0, 0.055], [0.044, 0.055], [0.046, 0.058], [0.046, 0.094], [0.04, 0.1], [0, 0.1]], 64)); k1.add(M.grey, extrude([[-0.034, 0.07], [0.034, 0.07], [0.034, 0.2], [0.03, h + 0.032], [0.018, h + 0.044], [-0.018, h + 0.044], [-0.03, h + 0.032], [-0.034, 0.2]], 0.05, 0.005), -0.062, 0, 0, [0, H, 0]); k1.add(M.grey, rbox(0.075, 0.03, 0.068, 0.006), -0.035, 0.085, 0);
  k1.add(M.black, puck(0.036, 0.012, 0.002, 56), -0.093, h, 0, [0, 0, H]); k1.add(M.anodBlue, puck(0.028, 0.004, 0.001, 48), -0.1, h, 0, [0, 0, H]); for (const [y, zz] of [[h - 0.055, 0.045], [0.075, 0.06]]) { k1.add(M.steel, cyl(0.0035, 0.0035, 0.09, 10), -0.05, y, zz + 0.03, [H, 0, 0]); k1.add(M.blackGloss, knurl(0.011, 0.024, 18), -0.05, y, zz + 0.085, [H, 0, 0]); } ra.add(k1.build());
  k2.add(M.black, puck(0.034, 0.02, 0.002, 56), -0.027, 0, 0, [0, 0, H]); k2.add(M.black, rbox(0.05, 0.05, 0.05, 0.006), 0.002, 0.0, 0); k2.add(M.black, rbox(0.08, 0.014, 0.13, 0.003), 0, 0.031, 0); for (const s of [-1, 1]) k2.add(s > 0 ? M.anodBlue : M.black, rbox(0.012, 0.016, 0.13, 0.002), s * 0.032, 0.046, 0); for (const q of [-0.035, 0.035]) k2.add(M.blackGloss, knurl(0.01, 0.016, 14), 0.052, 0.044, q, [0, 0, H]);
  dec.add(k2.build()); dec.position.y = h; const saddle = frame(0, 0.04, 0); dec.add(saddle); ra.add(dec); alt.add(ra); az.add(alt); g.add(az); return { group: g, az, alt, ra, dec, saddle, screws: flange(g, 1, 0.103) };
}
export function buildDobBase(): BaseModel & { head: HeadModel } {
  const M = mats(), g = new THREE.Group(), k = new Kit(), k1 = new Kit(), pivot = 0.62, w = 0.32, ra = new THREE.Group(), dec = new THREE.Group(), alt = new THREE.Group(), az = new THREE.Group();
  k.add(M.laminate, turned([[0, 0.035], [0.255, 0.035], [0.258, 0.038], [0.258, 0.05], [0.255, 0.053], [0, 0.053]], 72)); for (let i = 0; i < 3; i++) k.add(M.rubber, puck(0.03, 0.036), Math.cos(i * 2.094) * 0.2, 0.018, Math.sin(i * 2.094) * 0.2); k.add(M.steel, turned([[0.13, 0.053], [0.17, 0.053], [0.17, 0.06], [0.13, 0.06]], 60));
  k1.add(M.laminate, turned([[0, 0.061], [0.25, 0.061], [0.253, 0.064], [0.253, 0.076], [0.25, 0.079], [0, 0.079]], 72));
  const side: [number, number][] = [[-0.2, 0.079], [0.2, 0.079], [0.2, 0.22], [0.115, pivot - 0.02]]; for (let i = 0; i <= 14; i++) { const a = -0.25 - i / 14 * (PI - 0.5); side.push([Math.cos(a) * 0.066, pivot + Math.sin(a) * 0.066]); } side.push([-0.115, pivot - 0.02], [-0.2, 0.22]);
  for (const s of [-1, 1]) { k1.add(M.ply, metricUV(extrude(side, 0.018, 0.0015), 0.5, true), s * w / 2, 0, 0, [0, H, 0]); for (const q of [-0.8, 0.8]) k1.add(M.teflon, rbox(0.018, 0.004, 0.03, 0.001), s * w / 2, pivot - Math.cos(q) * 0.0635, Math.sin(q) * 0.0635, [-q, 0, 0]); }
  k1.add(M.ply, metricUV(rbox(w - 0.02, 0.3, 0.018, 0.002), 0.5, true), 0, 0.23, -0.15); k1.add(M.blackGloss, tube([[-0.06, 0.32, -0.161], [-0.05, 0.34, -0.19], [0.05, 0.34, -0.19], [0.06, 0.32, -0.161]], 0.008, 30, 10)); k1.add(M.black, rbox(0.17, 0.012, 0.075, 0.003), 0, 0.33, -0.2); for (let i = 0; i < 3; i++) k1.add(M.flock, new THREE.CircleGeometry(0.0165, 24).rotateX(-H), -0.052 + i * 0.052, 0.3365, -0.212);
  g.add(k.build()); ra.add(k1.build()); dec.position.y = pivot; const saddle = frame(0, -(SCOPES.dob.r), 0); dec.add(saddle); ra.add(dec); alt.add(ra); az.add(alt); g.add(az); const top = frame(0, 0, 0); g.add(top);
  return { group: g, top, head: { group: g, az, alt, ra, dec, saddle, screws: [] } };
}
export type { ScopeSpec };
