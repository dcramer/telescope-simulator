import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera } from 'three';
import { Kit } from '../src/core/kit';
import { House, type RoomId } from '../src/world/house';
import { Miniatures } from '../src/world/miniatures';
import { livingToys, kitchenToys } from '../src/world/toys';
import { workbench } from '../src/world/workbench';
import type { Noise } from '../src/world/things';

// Exercise the actual moving parts without loading textures or starting WebGL.
function room(id: RoomId, build: (s: Miniatures) => void) {
  const house = new House(), s = new Miniatures(house, id, new Kit());
  const material = new MeshStandardMaterial();
  s.mat = () => material;
  s.shade = () => {};
  const sounds: Noise[] = [];
  house.things.onNoise = n => sounds.push(n);
  build(s);
  const find = (label: string) => house.things.list.filter(t => t.label() === label);
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) for (const animate of house.things.animations) animate(1 / 60);
  };
  return { find, frames, sounds };
}

describe('house toys', () => {
  it('coasts when stopped and goes quiet at rest', () => {
    const { find, frames, sounds } = room('living', livingToys);
    const [record] = find('play the record'), platter = record.objs[0];
    record.use(); frames(72);
    const a = platter.rotation.y;
    frames(60);
    expect(a - platter.rotation.y).toBeCloseTo(2 * Math.PI * 100 / 180);
    record.use();
    const b = platter.rotation.y;
    frames(60);
    expect(b - platter.rotation.y).toBeGreaterThan(0);
    expect(b - platter.rotation.y).toBeLessThan(a - b);
    frames(120);
    const c = platter.rotation.y;
    sounds.length = 0; frames(90);
    expect(platter.rotation.y).toBe(c);
    expect(sounds).toHaveLength(0);
  });

  it('adds a third call every third time', () => {
    const { find, frames, sounds } = room('kitchen', kitchenToys);
    const [clock] = find('call the cuckoo');
    for (const count of [2, 2, 3, 2]) {
      sounds.length = 0;
      clock.use(); frames(105);
      expect(sounds.filter(n => typeof n === 'object')).toHaveLength(count);
    }
  });

  it('answers three quick taps and forgets isolated ones', () => {
    const { find, frames, sounds } = room('den', workbench);
    const [lever] = find('tap the telegraph');
    const replies = () => sounds.filter(n => typeof n === 'object' && n.hz === 545);
    lever.use(); frames(100);
    lever.use(); frames(10); lever.use(); frames(72);
    expect(replies()).toHaveLength(0);
    lever.use(); frames(78);
    expect(replies()).toHaveLength(3);
  });

  it('lifts the rocket only for the matching four notes and brings it back', () => {
    const { find, frames } = room('den', workbench);
    const keys = find('play the chime'), rocket = find('test the rocket lift')[0].objs[0];
    const atRest = rocket.position.y;
    const play = (notes: number[]) => {
      for (const i of notes) { keys[i].use(); frames(12); }
    };
    play([2, 0, 1, 3]);
    expect(rocket.position.y).toBe(atRest);
    play([2, 0, 3, 1]); frames(78);
    expect(rocket.position.y).toBeGreaterThan(atRest + 0.48);
    frames(100);
    expect(rocket.position.y).toBeCloseTo(atRest);
  });
});

it('keeps doorway and mirror sightlines and restores the furniture on leaving', () => {
  const house = new House();
  const eye = house.things.viewer.cam = new PerspectiveCamera();
  const levels = { living: 1, kitchen: 1, bath: 1, den: 1, bed: 1, strings: 0, porch: 0 };
  function prop(x: number, z: number) {
    const o = new Mesh(new BoxGeometry(0.1, 0.1, 0.1));
    o.position.set(x, 1, z);
    house.furnishings('living').add(o);
    return o;
  }
  const nearDoor = prop(-0.7, -13.45), inMirror = prop(2.15, -11.9), hidden = prop(-5, -12);
  eye.position.set(-0.7, 1.94, -16.1);
  house.update(0, levels);
  expect(nearDoor.visible).toBe(true);
  expect(inMirror.visible).toBe(true);
  expect(hidden.visible).toBe(false);
  eye.position.z = -12;
  house.update(0, levels);
  expect(hidden.visible).toBe(true);
});
