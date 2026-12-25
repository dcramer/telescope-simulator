import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Arm } from '../src/game/arms';

describe('reaching for a part', () => {
  for (const side of [-1, 1] as const) it(`opens, approaches from the outside and follows the part on side ${side}`, () => {
    const arm = new Arm(side), start = new Vector3(side * 0.28, -0.17, -0.38);
    const at = new Vector3(side * 0.15, -0.12, -0.44), q = new Quaternion();
    arm.aim('rest', 1, start, q, 'loose');
    const reach = () => arm.aim('e9', 1 / 60, at, q, 'barrel', 0.3);
    for (let i = 0; i < 9; i++) reach();
    expect(side * arm.pos.x).toBeGreaterThan(side * (start.x + at.x) / 2);
    expect(arm.lifting('e9')).toBe(0);
    const open = arm.fingers[1];
    for (let i = 0; i < 15; i++) reach();
    expect(arm.fingers[1]).toBeGreaterThan(open + 30);
    expect(arm.lifting('e9')).toBe(1);
    expect(arm.lifting('e32')).toBe(0);
    at.z -= 0.04;
    q.setFromAxisAngle(new Vector3(0, 1, 0), 0.3);
    reach();
    expect(arm.pos.distanceTo(at)).toBeLessThan(1e-6);
    expect(arm.quat.angleTo(q)).toBeLessThan(1e-6);
    const before = arm.pos.clone();
    arm.aim('rest', 0, start, new Quaternion(), 'loose');
    expect(arm.pos.distanceTo(before)).toBeLessThan(1e-6);
  });
});
