import * as THREE from 'three';
import { box, cyl, metricUV, rbox, turned } from '../core/kit';
import { rng } from '../core/noise';
import { Miniatures, ball, ring, pi, half, wave } from './miniatures';

export function bedroomToys(s: Miniatures) {
  const { mat: m } = s, gold = m('brass'), blue = m('quilt'), cream = m('linen');
  const globe = s.part(-2.53, 1.22, -16.86, -half, a => {
    a.add(m('walnut'), turned([[0.104, 0], [0.104, 0.014], [0.095, 0.021], [0.091, 0.058], [0, 0.058]]));
    a.add(gold, ring(0.096, 0.003), 0, 0.025, 0, [half, 0, 0]);
    a.add(cream, cyl(0.091, 0.094, 0.01), 0, 0.063);
    for (const x of [-0.048, 0.044]) {
      a.add(m('walnut'), cyl(0.005, 0.005, 0.03, 8), x, 0.082, -0.034);
      for (let i = 0; i < 3; i++) a.add(m('leaf'), cyl(0, 0.034 - i * 0.005, 0.082, 12), x, 0.125 + i * 0.025, -0.034);
    }
    a.add(blue, cyl(0.018, 0.027, 0.046), 0, 0.091, 0.03);
    a.add(cream, ball(0.022), 0, 0.119, 0.03);
    a.add(m('terra'), cyl(0, 0.029, 0.066), 0, 0.161, 0.03);
    a.add(m('cushion'), ball(0.009), 0, 0.125, 0.051);
    const glass = s.house.picture('bed', 'snowGlass', { transparent: true, opacity: 0.17, depthWrite: false, roughness: 0.1, color: 0x91c9ef });
    a.add(glass, new THREE.SphereGeometry(0.119, 40, 28, 0, 2 * pi, 0, 2.22), 0, 0.14);
    a.add(m('china'), new THREE.TorusGeometry(0.106, 0.002, 6, 14, 0.64), 0, 0.14, 0.054, [0, 0, 1.92]);
  });
  const random = rng(89);
  const flakes = s.part(0, 0.068, 0, 0, a => {
    for (let i = 0; i < 106; i++) {
      const radius = 0.045 + random() * 0.039, angle = random() * pi * 2;
      a.add(cream, new THREE.OctahedronGeometry(0.0024), radius * Math.cos(angle), random() * 0.137, radius * Math.sin(angle));
    }
  }, globe);
  flakes.scale.y = 0.01;
  s.impulse(globe, 'shake the snow globe', 'ratchet', 5, t => {
    globe.position.z = -16.86 + wave(t, 31) * 0.051;
    globe.position.y = 1.22 + Math.min(1, t * 8, Math.max(0, (1 - t) * 4)) * 0.056;
    flakes.rotation.y = 19 * (1 - (1 - t / 5) ** 3);
    flakes.scale.y = 0.01 + Math.min(1, t * 4, (5 - t) / 4) * 0.99;
  });
  const music = s.part(-2.53, 1.22, -16.49, -half, a => {
    a.add(m('walnut'), metricUV(rbox(0.25, 0.072, 0.198, 0.009), 0.54), 0, 0.036);
    a.add(blue, cyl(0.087, 0.087, 0.006), 0, 0.075);
    a.add(gold, ring(0.081, 0.003), 0, 0.079, 0, [half, 0, 0]);
    a.add(gold, rbox(0.04, 0.026, 0.01), 0, 0.054, 0.102);
  });
  const planet = s.part(0, 0.08, 0, 0, a => {
    a.add(gold, cyl(0.004, 0.004, 0.11, 10), 0, 0.055);
    a.add(m('cushion'), ball(0.051), 0, 0.113);
    for (let j = 0; j < 4; j++) a.add(j % 2 ? gold : cream, ring(0.069 + j * 0.007, 0.003), 0, 0.113, 0, [1.09, 0, 0.3]);
    a.add(gold, cyl(0.002, 0.002, 0.096, 8), 0.048, 0.026, 0, [0, 0, half]);
    a.add(cream, ball(0.012), 0.096, 0.026);
  }, music);
  let index = 0;
  s.impulse(music, 'wind the music box', 'ratchet', 8, (t, last) => {
    planet.rotation.y = pi * (t - t * t / 16) * 2;
    if (!last || Math.floor(t * 3) !== Math.floor(last * 3)) {
      const note = [0, 12, 7, 3, 10, 14, 19, 15, 5, 12, 8, 17][index++ % 12];
      s.sound(music, { hz: 523.25 * 2 ** (note / 12), gain: 0.059, decay: 1.35 });
    }
  });
  const robot = s.part(-2.5, 1.22, -16.09, -half, a => {
    a.add(m('terra'), ball(0.084), 0, 0.084);
    a.add(m('steel'), rbox(0.139, 0.112, 0.095, 0.013), 0, 0.201);
    a.add(m('black'), rbox(0.103, 0.044, 0.01), 0, 0.213, 0.049);
    for (const side of [-1, 1]) {
      a.add(m('cushion'), ball(0.013), side * 0.027, 0.212, 0.054);
      a.add(gold, cyl(0.022, 0.022, 0.025), side * 0.078, 0.201, 0, [0, 0, half]);
    }
    for (let i = -3; i <= 3; i++) a.add(m('black'), box(0.005, 0.016, 0.002), i * 0.009, 0.17, 0.048);
    a.add(gold, cyl(0.003, 0.003, 0.044), 0, 0.279);
    a.add(m('terra'), ball(0.012), 0, 0.302);
  });
  s.impulse(robot, 'rock the robot', { hz: 410, slide: 78, decay: 0.9 }, 2, t => {
    const a = 0.57 * wave(t, 17);
    robot.rotation.z = a;
    robot.position.y = 1.22 + 0.084 * (1 - Math.cos(a));
  });
  for (const z of [-16.86, -16.49, -16.09]) s.shade(-2.52, 1.22, z, 0.324, 0.34);
}

export function bathToys(s: Miniatures) {
  const { mat: m } = s;
  const cup = s.part(-1.925, 1.17, -15.982, half, a => {
    a.add(m('china'), turned([[0, 0], [0.041, 0], [0.054, 0.116], [0.048, 0.116], [0.036, 0.012], [0, 0.012]]));
  });
  const brushes = s.part(0, 0.012, 0, 0, a => {
    for (const sign of [-1, 1]) a.at(0.011 * sign, 0, 0, [0, 0, -sign * 0.185], () => {
      a.add(m(sign > 0 ? 'terra' : 'sofa'), rbox(0.014, 0.196, 0.011), 0, 0.098);
      for (let i = 0; i < 5; i++) a.add(m('white'), box(0.012, 0.004, 0.013), 0, 0.168 + 0.006 * i, 0.012);
    });
  }, cup);
  s.impulse(cup, 'flick the toothbrushes', 'knock', 1.2, t => brushes.rotation.x = 0.19 * wave(t, 38));
  s.shade(-1.925, 1.17, -15.982, 0.13, 0.13);

  const whale = s.part(-1.76, 0.94, -17.104, 0.46, a => {
    a.add(m('sofa'), ball(0.061), 0, 0.054, 0, [0, 0, 0], [1.6, 0.88, 0.93]);
    a.add(m('china'), ball(0.039), -0.019, 0.021, 0, [0, 0, 0], [1.86, 0.55, 1.2]);
    for (const sign of [-1, 1]) {
      a.add(m('black'), ball(0.007), -0.056, 0.059, 0.046 * sign);
      a.add(m('sofa'), ball(0.031), 0.095, 0.069, 0.021 * sign, [0, 0, 0.69], [1.3, 0.33, 0.82]);
    }
  });
  s.impulse(whale, 'squeeze the whale', 'squeak', 0.45, t => whale.scale.y = 1 - 0.53 * Math.sin(t * pi / 0.45));
  const tug = s.part(-1.32, 0.488, -17.44, 0, a => {
    a.add(m('terra'), cyl(0.072, 0.056, 0.059), 0, 0.044, 0, [0, 0, 0], [1.96, 1, 1]);
    a.add(m('china'), rbox(0.114, 0.078, 0.092), 0, 0.11);
    a.add(m('sofa'), rbox(0.13, 0.014, 0.104), 0, 0.154);
    a.add(m('black'), cyl(0.02, 0.022, 0.059), -0.024, 0.185);
    a.add(m('terra'), cyl(0.023, 0.023, 0.01), -0.024, 0.211);
    for (const i of [-1, 1]) {
      a.add(m('black'), cyl(0.023, 0.023, 0.112, 16), i * 0.069, 0.023, 0, [half, 0, 0]);
      for (const sign of [-1, 1]) a.add(m('quilt'), cyl(0.014, 0.014, 0.004), i * 0.023, 0.115, sign * 0.046, [half, 0, 0]);
    }
  });
  s.impulse(tug, 'wind the tugboat', 'ratchet', 4, (t, last) => {
    tug.position.x = -0.79 - 0.53 * Math.cos(t * half);
    if (t >= 2 && last < 2) s.sound(tug, { hz: 452, slide: 336, decay: 0.85 });
  });
}
