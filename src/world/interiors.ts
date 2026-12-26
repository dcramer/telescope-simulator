import * as THREE from 'three';
import { box, cyl, rbox, Kit } from '../core/kit';
import { rng } from '../core/noise';
import type { House, RoomId } from './house';
import { Miniatures, ball, half, pi, ring, wire } from './miniatures';
import { livingToys, kitchenToys } from './toys';
import { bedroomToys, bathToys } from './keepsakes';
import { workbench } from './workbench';

// A set of screen prints for the house and the postcard on the fridge.
function print(s: Miniatures, index: number) {
  const names = ['SATURN', 'MARS', 'EUROPA', 'LUNA', 'TITAN'];
  return s.ink(names[index], c => {
    const rand = rng(index + 31), tan = '#ffe3ae', sky = ['#162448', '#382139', '#132f44', '#203456', '#422c35'][index];
    const accent = ['#ed9561', '#ed633c', '#7cc9ca', '#bfccdb', '#f0af4e'][index];
    c.fillStyle = tan; c.fillRect(0, 0, 512, 704);
    c.save(); c.beginPath(); c.rect(19, 19, 474, 566); c.clip();
    const grad = c.createLinearGradient(0, 100, 0, 550);
    grad.addColorStop(0, sky); grad.addColorStop(1, accent);
    c.fillStyle = grad; c.fillRect(0, 0, 512, 600);
    for (let i = 0; i < 170; i++) {
      const x = rand() * 512, y = rand() * 450, r = rand() * 2.6;
      c.fillStyle = tan; c.fillRect(x, y, r, r);
      if (i % 12 === 0) { c.fillRect(x + 0.5, y - 6, 1, 14); c.fillRect(x - 5, y + 0.5, 12, 1); }
    }
    c.save(); c.translate(256, 226); c.rotate(-0.32);
    const rings = (front: boolean) => {
      if (index) return;
      for (let i = 0; i < 8; i++) {
        c.strokeStyle = i % 3 ? tan : accent; c.lineWidth = i % 3 ? 3 : 5;
        c.beginPath(); c.ellipse(0, 0, 172 + 8 * i, 39 + 2 * i, 0, front ? 0 : pi, front ? pi : 2 * pi); c.stroke();
      }
    };
    rings(false);
    c.save(); c.beginPath(); c.arc(0, 0, 135, 0, 2 * pi); c.clip();
    c.fillStyle = accent; c.fillRect(-140, -140, 280, 280);
    for (let i = 0; i < 58; i++) {
      c.fillStyle = i % 4 ? sky : tan; c.globalAlpha = rand() * 0.26;
      if (!index || index === 4) c.fillRect(-140, rand() * 280 - 140, 280, rand() * 8);
      else { c.beginPath(); c.arc(rand() * 270 - 135, rand() * 270 - 135, rand() * 22, 0, 7); c.fill(); }
    }
    c.globalAlpha = 0.65; c.fillStyle = sky;
    c.beginPath(); c.arc(0, 0, 136, -half, half); c.ellipse(0, 0, 73, 136, 0, half, -half, true); c.fill();
    c.restore(); rings(true); c.restore();
    for (let j = 0; j < 4; j++) {
      c.fillStyle = [tan, accent, sky, '#101626'][j];
      c.beginPath(); c.moveTo(0, 600);
      for (let i = 0; i <= 64; i++) c.lineTo(i * 8, 416 + j * 43 - Math.cos(i / 6 + index + j) * 29 + rand() * 20);
      c.lineTo(512, 600); c.fill();
    }
    c.restore();
    c.fillStyle = '#162337'; c.textAlign = 'center'; c.font = 'bold 52px serif';
    c.fillText(names[index].split('').join(' '), 256, 662);
  }, 512, 704);
}

function poster(s: Miniatures, x: number, y: number, z: number, yaw: number, w: number, index: number, hinged = false) {
  const h = w * 1.375, map = print(s, index);
  const draw = (k: Kit) => {
    k.add(s.mat('walnut'), box(w + 0.038, h + 0.038, 0.034, 0.57), w / 2, 0, 0.017);
    k.add(map, new THREE.PlaneGeometry(w, h), w / 2, 0, 0.0345);
    for (const sign of [-1, 1]) k.add(s.mat('brass'), box(0.005, h + 0.008, 0.006), w * (1 + sign) / 2, 0, 0.035);
  };
  const left = x - w / 2 * Math.cos(yaw), back = z + w / 2 * Math.sin(yaw);
  if (!hinged) { s.k.at(left, y, back, [0, yaw, 0], () => draw(s.k)); return; }
  const frame = s.part(left, y, back, yaw, draw);
  const sketch = s.ink('alien', c => {
    c.fillStyle = '#f2dcac'; c.fillRect(0, 0, 512, 512);
    c.strokeStyle = '#2d3550'; c.lineWidth = 8;
    c.beginPath(); c.ellipse(260, 188, 127, 124, 0, 0, 7); c.stroke();
    for (const sign of [-1, 1]) {
      c.beginPath(); c.ellipse(260 + sign * 66, 194, 27, 56, sign * 0.8, 0, 7); c.fillStyle = '#2d3550'; c.fill();
    }
    c.beginPath(); c.ellipse(260, 299, 212, 65, 0, 0, 7); c.fillStyle = '#ca6845'; c.fill(); c.stroke();
    for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(110 + i * 75, 301, 16, 0, 7); c.stroke(); }
    c.font = 'italic bold 54px serif'; c.fillStyle = '#2d3550'; c.fillText('03:17  ?', 160, 450);
  });
  s.k.add(sketch, new THREE.PlaneGeometry(0.37, 0.37), x, y, -14.063, [0, pi, 0.12]);
  for (const d of [-1, 1]) s.k.add(s.mat('brass'), cyl(0.013, 0.013, 0.082), left, y + d * 0.245, back);
  let open = false;
  s.use(frame, () => open ? 'close the frame' : 'swing the frame out', () => { open = !open; s.sound(frame, open ? 'cupboard' : 'cupboard-shut'); });
  s.house.things.animations.push(dt => frame.rotation.y = THREE.MathUtils.damp(frame.rotation.y, yaw - (open ? 1.24 : 0), 7, dt));
}

function outlet(s: Miniatures, x: number, z: number, yaw: number, end?: [number, number, number]) {
  const { k, mat: m } = s;
  k.at(x, 0.68, z, [0, yaw, 0], () => {
    k.add(m('white'), rbox(0.084, 0.132, 0.011), 0, 0, 0.005);
    for (const d of [-1, 1]) {
      k.add(m('china'), rbox(0.049, 0.046, 0.004), 0, d * 0.028, 0.012);
      for (const i of [-1, 1]) k.add(m('black'), box(0.003, 0.011, 0.002), i * 0.009, d * 0.028 + 0.005, 0.014);
      k.add(m('black'), ball(0.003), 0, d * 0.028 - 0.009, 0.014);
    }
    if (end) k.add(m('black'), rbox(0.032, 0.029, 0.042), 0, 0.028, 0.036);
  });
  if (end) {
    const a = x + 0.055 * Math.sin(yaw), b = z + 0.055 * Math.cos(yaw);
    k.add(m('black'), wire(0.004, [a, 0.71, b], [a, 0.58, b], [(end[0] + a) / 2, 0.413, (end[2] + b) / 2], end));
  }
}

export function interiors(h: House, kits: Record<RoomId, Kit>) {
  const scene = (r: RoomId) => new Miniatures(h, r, kits[r]);
  const l = scene('living'), b = scene('bed'), d = scene('den'), a = scene('bath'), kitchen = scene('kitchen');
  livingToys(l); kitchenToys(kitchen); bedroomToys(b); bathToys(a); workbench(d);
  poster(l, -2.625, 1.992, -10.161, pi, 0.832, 0);
  poster(l, -7.839, 1.897, -10.956, half, 0.504, 2);
  poster(kitchen, 4.115, 2.0, -13.939, 0, 0.548, 1);
  poster(kitchen, 4.819, 2.0, -13.939, 0, 0.548, 4);
  for (let i = 0; i < 3; i++) poster(b, -7.839, 2.167, -15.316 - i * 0.684, half, 0.558, [1, 3, 2][i]);
  poster(b, -4.872, 1.921, -14.081, pi, 0.615, 4, true);
  // Cedar blanket chest beneath the hinged print.
  b.k.add(b.mat('walnut'), box(0.91, 0.429, 0.478, 0.72, true), -4.872, 0.5745, -14.325);
  b.k.add(b.mat('oak'), rbox(0.926, 0.038, 0.492, 0.009), -4.872, 0.808, -14.325);
  for (const x of [-5.16, -4.584]) {
    b.k.add(b.mat('leather'), box(0.056, 0.415, 0.012, 0.16), x, 0.593, -14.565);
    b.k.add(b.mat('brass'), box(0.064, 0.067, 0.015), x, 0.759, -14.574);
    b.k.add(b.mat('leather'), box(0.056, 0.008, 0.48, 0.16), x, 0.831, -14.325);
  }
  b.shade(-4.872, 0.36, -14.325, 1.38, 0.73);
  poster(d, 5.299, 1.973, -17.839, 0, 0.71, 1);
  poster(a, -2.139, 1.9, -14.557, half, 0.44, 2);
  outlet(l, -6.975, -13.939, 0, [-7.25, 0.375, -13.35]);
  outlet(l, -4.098, -13.939, 0); outlet(l, 0.78, -10.161, pi);
  outlet(kitchen, 3.655, -13.939, 0); outlet(b, -4.507, -14.061, pi);
  outlet(d, 4.551, -17.839, 0, [4.14, 1.079, -17.706]);
  d.k.add(d.mat('black'), wire(0.004, [3.55, 1.13, -17.3], [3.653, 1.126, -17.447], [3.695, 1.126, -17.655], [3.55, 1.151, -17.634]));
  for (let row = 0; row < 4; row++) for (let key = 0; key < 15; key++)
    d.k.add(d.mat('blue'), box(0.022, 0.006, 0.022), 3.366 + key * 0.026, 1.141, -17.343 + row * 0.028);
  for (let i = 0; i < 3; i++) d.k.add(d.mat(['bkRust', 'bkBlue', 'linen'][i]), box(0.17, 0.024, 0.202, 0.32), 3.116, 1.132 + 0.024 * i, -17.309, [0, 0.11 * i, 0]);
  // Four canisters on a shelf below the wall units.
  const spice = kitchen.mat;
  kitchen.k.add(spice('oak'), box(0.136, 0.017, 0.54, 0.61), 6.154, 1.542, -11.345);
  for (const side of [-1, 1]) kitchen.k.add(spice('steel'), box(0.131, 0.042, 0.01), 6.156, 1.514, -11.345 + side * 0.218);
  for (let i = 0; i < 4; i++) {
    const z = -11.529 + i * 0.123, height = 0.118 + Math.sin(2 * i) * 0.026;
    kitchen.k.add(spice(['china', 'terra', 'china', 'sofa'][i]), cyl(0.048, 0.046, height), 6.149, 1.55 + height / 2, z);
    kitchen.k.add(spice('walnut'), cyl(0.046, 0.049, 0.019), 6.149, 1.559 + height, z);
    kitchen.k.add(spice('brass'), cyl(0.011, 0.007, 0.012), 6.149, 1.574 + height, z);
  }
  // Draped striped scarf, fringe and a loop around the peg.
  l.k.add(l.mat('quilt'), ring(0.062, 0.024), -7.761, 1.959, -11.67, [0, half, 0]);
  for (const sign of [-1, 1]) {
    const height = 0.686 + sign * 0.081;
    l.k.add(l.mat('quilt'), rbox(0.026, height, 0.087, 0.011), -7.763, 1.952 - height / 2, -11.67 + sign * 0.056);
    for (let i = 0; i < 3; i++) l.k.add(l.mat('cushion'), box(0.027, 0.014, 0.086), -7.763, 1.988 - height + i * 0.03, -11.67 + sign * 0.056);
    for (let i = 0; i < 9; i++) l.k.add(l.mat('quilt'), cyl(0.002, 0.002, 0.044, 6), -7.763, 1.931 - height, -11.71 + sign * 0.056 + i * 0.01);
  }
  for (const [s, x, y, z, width, depth] of [
    [l, -5.6, 0.36, -13.42, 2.85, 1.39], [l, -7.0, 0.36, -11.05, 1.18, 1.18],
    [l, -5.6, 0.374, -12.2, 1.63, 0.96], [l, -3.5, 0.36, -10.62, 0.69, 0.69],
    [b, -6.711, 0.374, -16, 3.174, 2.177], [b, -2.51, 0.36, -16.5, 0.76, 1.86],
    [d, 3.45, 0.36, -16.62, 0.881, 0.893], [d, 5.4, 0.36, -14.95, 1.271, 1.32],
    [kitchen, 3.7, 1.27, -12.47, 0.44, 0.44], [kitchen, 3.7, 0.36, -12.48, 2.185, 1.003],
    [a, 0.354, 0.36, -15.9, 0.938, 0.67], [a, -1.855, 0.36, -15.6, 0.94, 1.531],
  ] as const) s.shade(x, y, z, width, depth);
  // Small bottles and screw caps on the bath ledge.
  for (let i = 0; i < 4; i++) {
    const x = -1.86 + i * 0.088, height = [0.191, 0.129, 0.17, 0.074][i];
    a.k.add(a.mat(['sofa', 'china', 'terra', 'quilt'][i]), cyl(0.031, 0.035, height), x, 0.94 + height / 2, -17.772);
    a.k.add(a.mat('steel'), cyl(0.019, 0.021, 0.029), x, 0.954 + height, -17.772);
    a.k.add(a.mat('linen'), cyl(0.034, 0.035, 0.04), x, 0.94 + height / 2, -17.772);
  }
}

/** Quilt stitching and two hanging edges, over the mattress. */
export function bedspread(k: Kit, fabric: THREE.Material, linen: THREE.Material) {
  const quilt = new THREE.PlaneGeometry(1.43, 2.2, 60, 96).rotateX(-half);
  const p = quilt.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), u = Math.abs(z);
    const seam = Math.sin(x * 13 + z * 0.4) * Math.sin(z * 14);
    const fold = Math.sin(23 * x + z * 2.7) + 0.6 * Math.sin(41 * x + z);
    const drape = Math.max(0, u - 0.757);
    const drop = Math.sqrt(drape * drape + 0.005) - 0.07;
    p.setY(i, 0.923 + 0.016 * Math.abs(seam) + 0.007 * fold - drop);
    p.setZ(i, Math.sign(z) * (u - drape + Math.tanh(drape * 9) * (0.096 + fold * 0.009)));
  }
  quilt.computeVertexNormals();
  k.add(fabric, quilt, -6.416, 0, -16);
  k.add(fabric, rbox(1.405, 0.078, 1.66, 0.039, 4), -6.41, 0.879, -16);
  k.add(linen, rbox(0.212, 0.116, 1.699, 0.053, 4), -7.08, 0.898, -16);
}

// The hinge is on the right. Keep the papers in the door's own frame.
export function fridgeNotes(h: House, door: THREE.Object3D) {
  const kit = new Kit(), s = new Miniatures(h, 'kitchen', kit);
  const list = s.ink('groceries', c => {
    c.fillStyle = '#fff1c8'; c.fillRect(0, 0, 360, 480);
    c.fillStyle = '#91a8b2';
    for (let i = 0; i < 7; i++) c.fillRect(0, 104 + 56 * i, 360, 2);
    c.fillStyle = '#213f55'; c.font = 'italic 42px serif';
    for (const [i, text] of ['Milk', 'Coffee', 'Batteries', 'Red film'].entries()) c.fillText(text, 38, 151 + i * 56);
    c.fillRect(28, 193, 139, 4);
    c.beginPath(); c.arc(266, 370, 46, 0, 7); c.fill();
    c.fillStyle = '#fff1c8'; c.beginPath(); c.arc(244, 357, 44, 0, 7); c.fill();
  }, 360, 480);
  kit.at(-0.001, 0.171, 0.333, [0, -half, 0], () => {
    kit.add(list, new THREE.PlaneGeometry(0.161, 0.215), 0, 0, 0, [0, 0, -0.122]);
    kit.add(s.mat('terra'), cyl(0.019, 0.019, 0.009), 0.021, 0.084, 0.005, [half, 0, 0]);
    kit.add(s.mat('china'), box(0.176, 0.223, 0.002), 0.231, -0.078, 0.001, [0, 0, 0.21]);
    kit.add(print(s, 0), new THREE.PlaneGeometry(0.13, 0.179), 0.226, -0.063, 0.0022, [0, 0, 0.21]);
    kit.add(s.mat('cushion'), cyl(0.018, 0.018, 0.009), 0.192, 0.011, 0.007, [half, 0, 0]);
  });
  door.add(kit.build(false));
}
