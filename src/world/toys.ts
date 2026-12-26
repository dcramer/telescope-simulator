import * as THREE from 'three';
import { box, cyl, metricUV, rbox, turned } from '../core/kit';
import { Miniatures, ball, ring, half, pi, wave, wire } from './miniatures';

export function livingToys(s: Miniatures) {
  const { k, mat: m } = s, gold = m('brass'), black = m('black');
  // Record console under the wall between the window and the garden doors.
  const x = -2.61, z = -10.445;
  k.at(x, 0.36, z, [0, pi, 0], () => {
    for (const sign of [-1, 1]) {
      for (const d of [-1, 1]) k.add(m('walnut'), cyl(0.032, 0.019, 0.18), sign * 0.405, 0.09, d * 0.151);
      k.add(m('oak'), box(0.99, 0.03, 0.46, 0.74, true), 0, 0.41 + sign * 0.215, 0);
      k.add(m('walnut'), box(0.025, 0.4, 0.45, 0.72), sign * 0.478, 0.41, 0);
      k.add(m('leather'), box(0.26, 0.398, 0.43, 0.21), sign * 0.33, 0.41, -0.01);
      for (let j = -5; j <= 5; j++) k.add(m('walnut'), box(0.009, 0.4, 0.012, 0.73), sign * 0.33 + j * 0.024, 0.41, 0.212);
      k.add(gold, box(0.045, 0.011, 0.008), sign * 0.33, 0.244, 0.221);
    }
    k.add(black, box(0.4, 0.4, 0.01), 0, 0.41, -0.215);
    for (let i = 0; i < 33; i++) k.add(m(['bkRust', 'bkBlue', 'linen', 'bkOchre', 'black'][i * i % 5]),
      box(0.009, 0.315, 0.315), -0.185 + i * 0.011, 0.3675, 0.03 + 0.009 * Math.sin(i * 2));
    k.add(m('walnut'), metricUV(rbox(0.496, 0.065, 0.376, 0.009), 0.7), 0, 0.6725, 0);
    k.add(black, rbox(0.48, 0.01, 0.36), 0, 0.71, 0);
    k.add(m('steel'), cyl(0.154, 0.154, 0.022, 64), -0.045, 0.726, 0);
    k.add(gold, cyl(0.019, 0.019, 0.026), 0.193, 0.728, -0.12);
    k.add(m('steel'), cyl(0.014, 0.014, 0.02), 0.2, 0.725, 0.14);
  });
  s.shade(x, 0.36, z, 1.37, 0.77);
  const vinyl = s.part(x + 0.045, 1.099, z, 0, a => {
    a.add(m('screen'), cyl(0.15, 0.15, 0.003, 80));
    for (let i = 1; i < 13; i++) a.add(black, ring(0.053 + i * 0.0075, 0.0005), 0, 0.0015, 0, [half, 0, 0]);
    a.add(m('terra'), cyl(0.049, 0.049, 0.001), 0, 0.002);
    a.add(m('china'), cyl(0.013, 0.013, 0.001), 0, 0.003, 0.027);
    a.add(gold, cyl(0.004, 0.004, 0.012), 0, 0.006);
  });
  const arm = s.part(x - 0.193, 1.11, z + 0.12, pi, a => {
    a.add(m('steel'), cyl(0.012, 0.012, 0.034));
    a.add(m('steel'), cyl(0.004, 0.004, 0.178, 12), 0, 0.011, 0.07, [half, 0, 0]);
    a.add(black, box(0.019, 0.014, 0.033), 0, 0.006, 0.164);
    a.add(gold, cyl(0.001, 0.001, 0.009, 8), 0, -0.005, 0.165);
  });
  let playing = false, speed = 0, beat = 0, swing = 0;
  const riff = [0, 7, 14, 10, 17, 14, 7, 10, -5, 5, 12, 9, 16, 12, 5, 7];
  s.use(vinyl, () => playing ? 'stop the record' : 'play the record', () => {
    playing = !playing; s.sound(vinyl, 'key');
  });
  s.house.things.animations.push(dt => {
    if (!playing && !speed && !swing) return;
    speed = THREE.MathUtils.clamp(speed + dt * (playing ? 1.5 : -0.52), 0, 1);
    vinyl.rotation.y -= speed * dt * 2 * pi * (100 / 3) / 60;
    swing = THREE.MathUtils.clamp(swing + dt * (playing ? 2 : speed ? 0 : -2), 0, 1);
    arm.rotation.y = pi - swing * 0.64;
    arm.rotation.x = -0.1 * Math.sin(pi * swing);
    if (swing < 1) return;
    const next = beat + dt * speed * 5;
    if (Math.floor(next) > Math.floor(beat) && speed > 0.12) {
      const i = Math.floor(beat) % riff.length;
      s.sound(vinyl, { hz: 220 * speed * 2 ** (riff[i] / 12), decay: 0.74, gain: 0.052 * speed });
      if (!(i % 4)) s.sound(vinyl, { hz: (i < 8 ? 110 : 82.4) * speed, decay: 1, gain: 0.1 * speed });
    }
    beat = next;
  });

  for (let i = -1; i <= 1; i++) k.add(gold, wire(0.007, [-7.82, 2, -11.95 + i * 0.28],
    [-7.744, 1.985, -11.95 + i * 0.28], [-7.728, 2.034, -11.95 + i * 0.28]));
  const keys = s.part(-7.752, 1.99, -11.95, half, a => {
    a.add(m('steel'), ring(0.034, 0.003), 0, -0.031);
    a.add(m('terra'), rbox(0.043, 0.065, 0.009, 0.004), 0, -0.067, -0.004);
    a.add(gold, cyl(0.012, 0.012, 0.003), 0, -0.054, 0.002, [half, 0, 0]);
    for (const i of [-1, 1]) a.at(0.014 * i, -0.06, 0.007, [0, 0, i * 0.18], () => {
      const metal = i < 0 ? gold : m('steel');
      a.add(metal, ring(0.014, 0.005), 0, -0.01);
      a.add(metal, box(0.012, 0.062, 0.005), 0, -0.058);
      for (let j = 0; j < 3; j++) a.add(metal, box(0.012, 0.006, 0.005), 0.01, -0.06 - j * 0.011);
    });
  });
  s.impulse(keys, 'jingle the keys', 'jingle', 2, t => keys.rotation.z = wave(t, 12));
  const bell = s.part(0.44, 1.178, -13.75, 0, a => {
    a.add(black, cyl(0.064, 0.068, 0.015), 0, 0.0075);
    a.add(gold, turned([[0.059, 0.019], [0.057, 0.04], [0.049, 0.055], [0.032, 0.066], [0.01, 0.07], [0, 0.07]]));
  });
  const button = s.part(0, 0.08, 0, 0, a => {
    a.add(gold, cyl(0.005, 0.005, 0.025)); a.add(gold, cyl(0.017, 0.017, 0.006), 0, 0.012);
  }, bell);
  s.impulse(bell, 'ring the bell', { hz: 1450, decay: 2.1 }, 0.24, t => button.position.y = 0.08 - 0.014 * Math.sin(pi * t / 0.24));
  s.shade(0.44, 1.178, -13.75, 0.19, 0.19);
}

export function kitchenToys(s: Miniatures) {
  const { mat: m } = s, gold = m('brass'), steel = m('steel'), dark = m('black');
  const mill = s.part(3.163, 1.27, -12.43, 0.2, a => {
    a.add(m('walnut'), metricUV(rbox(0.155, 0.14, 0.155), 0.48), 0, 0.07);
    a.add(m('oak'), box(0.13, 0.055, 0.009, 0.4), 0, 0.047, 0.082);
    a.add(gold, ball(0.011), 0, 0.047, 0.093);
    a.add(gold, turned([[0.045, 0.14], [0.048, 0.172], [0.077, 0.215], [0.072, 0.215], [0.043, 0.173], [0, 0.173]]));
    a.add(steel, cyl(0.007, 0.007, 0.08), 0, 0.209);
    for (let i = 0; i < 26; i++) a.add(m('leather'), ball(0.01), 0.047 * Math.cos(i * 2.4) * Math.sqrt(i / 26), 0.188, 0.047 * Math.sin(i * 2.4) * Math.sqrt(i / 26));
  });
  const crank = s.part(0, 0.246, 0, 0, a => {
    a.add(steel, rbox(0.128, 0.008, 0.017), 0.052);
    a.add(m('walnut'), ball(0.019), 0.105, 0.026, 0, [0, 0, 0], [1, 1.4, 1]);
  }, mill);
  s.impulse(mill, 'grind the coffee', 'ratchet', 1.2, (t, prev) => {
    crank.rotation.y = 6 * pi * (1 - (1 - t / 1.2) ** 2);
    if (Math.floor(t * 5) !== Math.floor(prev * 5) && t < 1) s.sound(mill, 'ratchet');
  });
  s.shade(3.163, 1.27, -12.43, 0.27, 0.26);
  const timer = s.part(3.362, 1.27, -12.34, 0, a => {
    a.add(m('china'), cyl(0.057, 0.046, 0.04), 0, 0.02);
    a.add(dark, box(0.005, 0.017, 0.004), 0, 0.03, 0.055);
  });
  const dial = s.part(0, 0.041, 0, 0, a => {
    a.add(m('terra'), turned([[0.057, 0], [0.057, 0.022], [0.05, 0.04], [0.032, 0.052], [0, 0.056]]));
    a.add(m('terra'), rbox(0.068, 0.031, 0.014, 0.006), 0, 0.062);
    for (let i = 0; i < 30; i++) a.at(0, 0, 0, [0, i * pi / 15, 0], () =>
      a.add(m('white'), box(0.002, i % 5 ? 0.008 : 0.019, 0.001), 0, 0.011, 0.057));
  }, timer);
  s.impulse(timer, 'wind the timer', 'ratchet', 5.3, (t, last) => {
    dial.rotation.y = pi * 1.8 * Math.min(t / 0.3, (5.3 - t) / 5);
    if (t === 5.3) s.sound(timer, { hz: 1980, decay: 1.4 });
    else if (Math.floor(t * 2) !== Math.floor(last * 2)) s.sound(timer, 'key');
  });
  s.shade(3.362, 1.27, -12.34, 0.16, 0.16);
  const tin = s.part(4.14, 1.27, -12.48, -0.18, a => {
    a.add(m('quilt'), cyl(0.125, 0.125, 0.098, 48, true), 0, 0.049);
    a.add(steel, cyl(0.123, 0.123, 0.097, 48, true).scale(-1, 1, 1), 0, 0.049);
    a.add(steel, cyl(0.124, 0.124, 0.007), 0, 0.004);
    for (const h of [0.006, 0.079, 0.097]) a.add(gold, ring(0.124, 0.002), 0, h, 0, [half, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const x = Math.sin(i * pi / 3) * 0.078, z = Math.cos(i * pi / 3) * 0.078;
      for (let j = 0; j < 5; j++) a.add(m('cushion'), cyl(0.034, 0.034, 0.013, 16), x, 0.014 + j * 0.013, z);
      for (let j = 0; j < 5; j++) a.add(m('leather'), ball(0.0035), x + 0.02 * Math.cos(j * 5), 0.072, z + 0.018 * Math.sin(j * 5));
    }
    // A tiny red hat among the biscuits.
    a.add(m('cushion'), cyl(0.036, 0.036, 0.013), 0, 0.014);
    a.add(m('terra'), cyl(0.006, 0.042, 0.058), 0, 0.049);
    a.add(m('linen'), ball(0.014), 0, 0.081);
    a.add(m('china'), ring(0.039, 0.006), 0, 0.024, 0, [half, 0, 0]);
  });
  const lid = s.part(0, 0.099, -0.125, 0, a => {
    a.add(m('sofa'), cyl(0.128, 0.128, 0.012, 48), 0, 0.006, 0.125);
    for (const r of [0.051, 0.112]) a.add(gold, ring(r, 0.002), 0, 0.012, 0.125, [half, 0, 0]);
    a.add(gold, cyl(0.031, 0.031, 0.002), 0, 0.013, 0.125);
    for (let i = 0; i < 12; i++) a.add(m('linen'), cyl(0.009, 0.009, 0.002, 4), 0.082 * Math.cos(i * pi / 6), 0.013, 0.125 + 0.082 * Math.sin(i * pi / 6));
  }, tin);
  let open = false;
  s.use(tin, () => (open ? 'close' : 'open') + ' the biscuit tin', () => { open = !open; s.sound(tin, 'pop'); });
  s.house.things.animations.push(dt => lid.rotation.x = THREE.MathUtils.damp(lid.rotation.x, open ? -1.8 : 0, 10, dt));
  s.shade(4.14, 1.27, -12.48, 0.36, 0.36);
  cuckoo(s);
}

function cuckoo(s: Miniatures) {
  const { mat: m } = s, gold = m('brass');
  const clock = s.part(3.25, 1.946, -13.856, 0, a => {
    a.add(m('walnut'), box(0.362, 0.45, 0.164, 0.55));
    for (const sign of [-1, 1]) {
      a.add(m('oak'), box(0.32, 0.028, 0.206, 0.6), 0.126 * sign, 0.311, 0.015, [0, 0, -sign * 0.59]);
      a.add(m('walnut'), box(0.064, 0.195, 0.16, 0.52), 0.142 * sign, 0.212);
      a.add(gold, cyl(0.003, 0.003, 0.27, 8), 0.13 * sign, -0.351, 0.044);
      a.add(m('walnut'), ball(0.032), 0.13 * sign, -0.495, 0.044, [0, 0, 0], [1, 2.2, 1]);
    }
    a.add(m('oak'), box(0.139, 0.009, 0.232, 0.4), 0, 0.228, 0.075);
    a.add(m('black'), box(0.22, 0.166, 0.018), 0, 0.295, -0.071);
    a.add(gold, ring(0.143, 0.009), 0, -0.034, 0.089);
    a.add(m('linen'), cyl(0.142, 0.142, 0.009, 56), 0, -0.034, 0.088, [half, 0, 0]);
    for (let i = 0; i < 12; i++) a.at(0, -0.034, 0.095, [0, 0, i * pi / 6], () =>
      a.add(m('black'), box(0.009, i % 3 ? 0.017 : 0.027, 0.002), 0, 0.111));
  });
  const hand = (l: number, z: number) => s.part(0, -0.034, z, 0, a =>
    a.add(m('black'), box(0.012, l, 0.003), 0, l / 2 - 0.013), clock);
  const hour = hand(0.084, 0.1), minute = hand(0.116, 0.105);
  s.house.things.kitchenClock = h => { hour.rotation.z = -h * pi / 6; minute.rotation.z = -h * 2 * pi; };
  const bob = s.part(0, -0.225, 0, 0, a => {
    a.add(gold, cyl(0.006, 0.006, 0.273), 0, -0.135);
    a.add(gold, cyl(0.042, 0.042, 0.02), 0, -0.28, 0, [half, 0, 0]);
  }, clock);
  let elapsed = 0, calls = 0;
  s.house.things.animations.push(dt => bob.rotation.z = Math.sin((elapsed += dt) * 5.91) * 0.22);
  const bird = s.part(0, 0.274, 0, 0, a => {
    a.add(m('cushion'), ball(0.039));
    for (const sign of [-1, 1]) {
      a.add(m('bkRust'), ball(0.019), sign * 0.035, -0.007, -0.008, [0.48, 0, 0], [0.48, 0.72, 1.62]);
      a.add(gold, cyl(0.003, 0.003, 0.01, 6), sign * 0.011, -0.037);
    }
    a.add(m('terra'), cyl(0, 0.018, 0.038), 0, -0.003, 0.045, [half, 0, 0]);
    for (const sign of [-1, 1]) a.add(m('black'), ball(0.005), sign * 0.015, 0.01, 0.034);
  }, clock);
  const hat = s.part(0, 0.027, 0, 0, a => a.add(m('terra'), cyl(0, 0.033, 0.043), 0, 0.0215), bird);
  hat.visible = false;
  s.impulse(clock, 'call the cuckoo', 'key', 1.6, (t, last) => {
    if (!last) hat.visible = ++calls % 3 === 0;
    bird.position.z = Math.min(1, t * 4, (1.6 - t) * 4) * 0.152;
    bird.rotation.y = 0.28 * Math.sin(9 * t);
    for (const at of [0.26, 0.58, 0.92]) if (t >= at && last < at && (at < 0.9 || hat.visible))
      s.sound(clock, { hz: at === 0.58 ? 790 : 960, slide: 625, decay: 0.32 });
  });
}
