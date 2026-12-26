import * as THREE from 'three';
import { Kit, canvasTex } from '../core/kit';
import type { House, RoomId } from './house';
import type { Noise } from './things';

export const pi = Math.PI, half = pi / 2;
export const ball = (r: number) => new THREE.SphereGeometry(r, 18, 12);
export const ring = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 6, 36);
export const wire = (r: number, ...path: [number, number, number][]) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), path.length * 4, r, 6);
export const wave = (t: number, speed = 18) => Math.sin(t * speed) * Math.exp(-t * 3);

type Draw = (k: Kit) => void;
type Node = THREE.Object3D;

/** Fixed parts share the house batches. Only the pieces that move need their own draw calls. */
export class Miniatures {
  constructor(readonly house: House, readonly room: RoomId, readonly k: Kit) {}
  mat = (name: string) => this.house.paint(this.room, name);
  ink = (key: string, draw: (c: CanvasRenderingContext2D) => void, w = 512, h = w) =>
    this.house.picture(this.room, key, { map: canvasTex(w, h, draw), roughness: 0.73 });

  part(x: number, y: number, z: number, yaw: number, draw: Draw, parent: Node = this.house.furnishings(this.room)) {
    const kit = new Kit();
    draw(kit);
    const obj = kit.build(false);
    obj.position.set(x, y, z); obj.rotation.y = yaw;
    parent.add(obj);
    return obj;
  }

  sound(obj: Node, noise: Noise) {
    this.house.things.onNoise(noise, obj.getWorldPosition(new THREE.Vector3()));
  }

  use(obj: Node, label: string | (() => string), play: () => void) {
    this.house.things.list.push({ room: this.room, objs: [obj], label: typeof label === 'string' ? () => label : label, use: play });
  }

  /** One impulse per press, with a finite settling time. */
  impulse(obj: Node, label: string, noise: Noise, duration: number, pose: (seconds: number, previous: number) => void) {
    let age = duration;
    this.use(obj, label, () => {
      age = 0;
      this.sound(obj, noise);
    });
    this.house.things.animations.push(dt => {
      if (age >= duration) return;
      const prev = age;
      age = Math.min(duration, age + dt);
      pose(age, prev);
    });
  }

  private contact?: THREE.Material;
  shade(x: number, y: number, z: number, w: number, d: number, angle = 0) {
    this.contact ??= this.house.picture(this.room, 'contact', {
      color: 0, transparent: true, depthWrite: false, map: canvasTex(64, 64, c => {
        const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, '#000c'); grad.addColorStop(0.54, '#0008'); grad.addColorStop(1, '#0000');
        c.fillStyle = grad; c.fillRect(0, 0, 64, 64);
      }),
    });
    this.k.add(this.contact, new THREE.PlaneGeometry(w, d).rotateX(-half), x, y + 0.001, z, [0, angle, 0]);
  }
}
