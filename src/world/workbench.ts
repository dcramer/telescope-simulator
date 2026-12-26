import { box, cyl, rbox } from '../core/kit';
import { Miniatures, ball, half, pi, ring, wire } from './miniatures';

export function workbench(s: Miniatures) {
  const { mat: m, k } = s, brass = m('brass'), steel = m('steel'), black = m('black');
  const x = 3.914, z = -14.329, y = 1.204;
  k.add(m('oak'), box(1.72, 0.044, 0.472, 0.77, true), x, y - 0.022, z);
  for (const side of [-1, 1]) {
    for (const d of [-1, 1]) k.add(m('walnut'), box(0.05, 0.8, 0.05, 0.7), x + side * 0.785, 0.76, z + d * 0.184);
    k.add(m('walnut'), box(1.54, 0.082, 0.024, 0.72), x, 1.119, z + side * 0.184);
  }
  s.shade(x, 0.36, z, 2.14, 0.82);
  // A colour score on the rail. Playing the four marks raises the rocket.
  const colours = ['terra', 'cushion', 'sofa', 'quilt', 'bkPlum'], score = [2, 0, 3, 1];
  const rocket = s.part(3.49, y, z, pi, a => {
    a.add(m('china'), cyl(0.061, 0.061, 0.245), 0, 0.2);
    a.add(m('terra'), cyl(0, 0.061, 0.134), 0, 0.389);
    a.add(steel, cyl(0.032, 0.048, 0.046), 0, 0.058);
    a.add(brass, ring(0.026, 0.006), 0, 0.242, 0.057);
    a.add(black, cyl(0.023, 0.023, 0.01), 0, 0.242, 0.059, [half, 0, 0]);
    for (let i = 0; i < 3; i++) a.at(0, 0, 0, [0, i * 2 * pi / 3, 0], () =>
      a.add(m('terra'), rbox(0.06, 0.14, 0.017), 0.078, 0.079, 0, [0, 0, 0.4]));
  });
  k.add(steel, cyl(0.013, 0.013, 0.698), 3.49, y + 0.349, z + 0.117);
  const slider = s.part(3.49, y, z, 0, a => a.add(steel, box(0.043, 0.028, 0.089), 0, 0.17, 0.094));
  let launch = 0, matched = 0;
  s.use(rocket, 'test the rocket lift', () => { if (!launch) { launch = 0.01; s.sound(rocket, 'ratchet'); } });
  let full = false;
  s.house.things.animations.push(dt => {
    if (!launch) return;
    launch += dt;
    const t = Math.min(1, launch / (full ? 3 : 1));
    slider.position.y = rocket.position.y = y + (full ? 0.493 : 0.067) * Math.sin(t * pi) ** 2;
    if (t === 1) { launch = 0; full = false; s.sound(rocket, 'knock'); }
  });
  k.add(m('walnut'), box(0.458, 0.044, 0.32, 0.65, true), 4.026, y + 0.022, z);
  for (let i = 0; i < 4; i++) k.add(m(colours[score[i]]), cyl(0.011, 0.011, 0.003), 4.083 - i * 0.038, y + 0.045, z - 0.141);
  for (let i = 0; i < 5; i++) {
    const len = 0.264 - i * 0.024;
    const key = s.part(4.2 - i * 0.087, y + 0.069, z + 0.017, pi, a => {
      a.add(m(colours[i]), rbox(0.075, 0.019, len, 0.004));
      for (const d of [-1, 1]) a.add(brass, cyl(0.007, 0.007, 0.01), 0, 0.01, d * len * 0.286);
    });
    for (const d of [-1, 1]) k.add(black, cyl(0.013, 0.013, 0.016), key.position.x, y + 0.052, key.position.z + d * len * 0.286);
    const hz = 523.25 * 2 ** ([0, 2, 4, 7, 9][i] / 12);
    s.impulse(key, 'play the chime', { hz, decay: 1.3 }, 0.32, (t, prev) => {
      key.position.y = y + 0.069 - 0.011 * Math.sin(pi * t / 0.32);
      if (prev) return;
      matched = score[matched] === i ? matched + 1 : +(i === score[0]);
      if (matched === score.length) {
        matched = 0; launch = 0.01; full = true;
        s.sound(rocket, { hz: 95, slide: 1190, decay: 2.1 });
      }
    });
  }
  s.shade(4.026, y, z, 0.66, 0.52);
  s.shade(3.49, y, z, 0.34, 0.34);

  const lever = s.part(4.525, y + 0.051, z, pi, a => {
    a.add(brass, rbox(0.035, 0.011, 0.205), 0, 0.008, 0.027);
    a.add(black, cyl(0.037, 0.035, 0.028), 0, 0.032, 0.102);
    a.add(brass, cyl(0.013, 0.013, 0.067), 0, 0, 0, [0, 0, half]);
  });
  k.add(m('walnut'), box(0.174, 0.021, 0.308, 0.57), 4.525, y + 0.0105, z);
  for (const d of [-1, 1]) k.add(steel, box(0.014, 0.042, 0.045), 4.525 + d * 0.026, y + 0.042, z);
  k.add(brass, cyl(0.01, 0.01, 0.014), 4.525, y + 0.028, z - 0.104);
  let taps = 0, reply = 0;
  s.impulse(lever, 'tap the telegraph', { hz: 758, decay: 0.14 }, 1.5, (t, prev) => {
    lever.rotation.x = 0.167 * Math.sin(pi * Math.min(1, t / 0.196));
    if (!prev && ++taps === 3) { taps = 0; reply = 0.01; }
    if (t === 1.5) taps = 0;
  });
  s.house.things.animations.push(dt => {
    if (!reply) return;
    for (const at of [0.49, 0.75, 1.01]) if (reply < at && reply + dt >= at) s.sound(lever, { hz: 545, decay: 0.2 });
    reply = reply > 1.1 ? 0 : reply + dt;
  });

  // Five touching balls. At contact the other end takes over the swing.
  const cradle = s.part(4.088, 1.12, -17.345, -0.11, a => {
    a.add(m('walnut'), box(0.293, 0.022, 0.168, 0.55), 0, 0.011);
    for (const side of [-1, 1]) {
      const d = side * 0.064;
      a.add(steel, wire(0.005, [-0.13, 0.022, d], [-0.13, 0.212, d], [-0.118, 0.224, d], [0.118, 0.224, d], [0.13, 0.212, d], [0.13, 0.022, d]));
    }
  });
  const balls = Array.from({ length: 5 }, (_, i) => s.part((i - 2) * 0.042, 0.224, 0, 0, a => {
    for (const d of [-1, 1]) a.add(black, cyl(0.001, 0.001, 0.166, 6), 0, -0.076, d * 0.032, [-d * 0.399, 0, 0]);
    a.add(steel, ball(0.021), 0, -0.152);
  }, cradle));
  s.shade(4.088, 1.12, -17.345, 0.42, 0.27);
  s.impulse(cradle, 'swing the steel balls', 'knock', 6, (t, last) => {
    const v = Math.sin(t * 8) * (1 - t / 6) ** 2 * 0.84;
    balls[0].rotation.z = Math.min(0, v); balls[4].rotation.z = Math.max(0, v);
    if (Math.floor(t * 8 / pi) !== Math.floor(last * 8 / pi) && t < 5) s.sound(cradle, 'knock');
  });
}
