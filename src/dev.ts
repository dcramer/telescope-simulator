// Developer bench for checking the sky on its own. Not part of the game build.
import * as THREE from 'three';
import { Pipeline } from './core/pipeline';
import { OpticsRenderer, type Optic } from './core/optics';
import { Sky, NAKED, STAR_LAYER, CHART_LAYER } from './sky/sky';
import { TARGETS } from './sky/catalog';
import { vec } from './sky/ephem';
import { loadSkyTextures } from './core/assets';
const r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); r.autoClear = false;
document.body.append(r.domElement);
const pipe = new Pipeline(r), opt = new OpticsRenderer(pipe), sky = new Sky(), scene = new THREE.Scene();
const W = innerWidth, H = innerHeight; r.setSize(W, H); pipe.resize(W, H); opt.resize(W, H);
await sky.load('/data/', await loadSkyTextures('/data/')); sky.addTo(scene);
Object.assign(window, {
  sky, TARGETS,
  naked(ms: number, az: number, alt: number, fov = 70, chart = false) {
    sky.eph.set(ms); sky.tick(1); sky.chart.visible = chart; const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 3000); c.position.set(0, 1.6, 0);
    const a = az * Math.PI / 180, e = alt * Math.PI / 180; c.lookAt(Math.sin(a) * Math.cos(e), 1.6 + Math.sin(e), -Math.cos(a) * Math.cos(e)); c.updateMatrixWorld(); c.layers.enable(STAR_LAYER); c.layers.enable(CHART_LAYER);
    sky.prepare(c, { ...NAKED, pxPerRad: H / 2 / Math.tan(fov * Math.PI / 360) }, W, H); pipe.ao = false; pipe.exposure = 2.2; pipe.render(scene, c, 1);
  },
  look(ms: number, id: string, o: Partial<Optic> = {}) {
    sky.eph.set(ms); sky.tick(1); const t = TARGETS.find((x) => x.id === id)!; const d = t.body ? sky.eph.bodies.get(t.body)!.dir : vec(t.ra, t.dec);
    const op: Optic = { aperture: 203, focal: 1200, power: 60, field: 1.1, apparent: 68, flip: 'none', obstruction: 0.3, spikes: false, focusError: 0, seeing: 1.2, uhc: false, moonFilter: false, capped: false, bahtinov: false, stray: 0, adapted: 1, ...o };
    const w = sky.eph.toWorld(d.clone()); const up = new THREE.Vector3(0, 0, 1).applyMatrix4(sky.eph.rot);
    opt.aim(op, new THREE.Vector3(0, 1.4, 0), w, up); opt.render(scene, sky, op, w, 1); return [w.y.toFixed(2), d.toArray()];
  }, ready: true,
});
import { Yard } from './world/yard';
Object.assign(window, { yard(ms: number, x: number, y: number, z: number, az: number, alt: number, lights = 1, fov = 70, exp = 1.4) {
  let Y = (window as any)._y as Yard; if (!Y) { const t = performance.now(); Y = (window as any)._y = new Yard(); Y.build(import.meta.env.BASE_URL + "data/"); scene.add(Y.group); console.warn('build ms', performance.now() - t); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; }
  Y.setLights(lights ? { porch: 1, strings: 1, living: 1, kitchen: 1 } : {}); Y.shed = lights ? 2 : 0; sky.eph.set(ms); sky.tick(1); Y.update(5, 3, sky.moonDir(), sky.moonlight);
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.05, 3000); c.position.set(x, y, z); const a = az * Math.PI / 180, e = alt * Math.PI / 180; c.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); c.updateMatrixWorld(); c.layers.enable(STAR_LAYER);
  Y.grass.update(c.position, 1); sky.prepare(c, { ...NAKED, pxPerRad: H / 2 / Math.tan(fov * Math.PI / 360), milky: 0.4 * (1 - 0.6 * sky.moonlight) }, W, H); pipe.ao = true; pipe.exposure = exp; pipe.render(scene, c, 1); const t = performance.now(); for (let i = 0; i < 20; i++) pipe.render(scene, c, 1); r.getContext().finish(); const px = new Uint8Array(4); r.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px); return [((performance.now() - t) / 20).toFixed(1) + 'ms', r.info.render.triangles, r.info.memory.geometries];
} });
import { Rig, buildPart } from './gear/rig';
import { PARTS } from './gear/specs';
Object.assign(window, { rigShot(ids: string[], cam: number[], look: number[], fov = 35, aim?: number[]) {
  const w = window as any; w.yard(Date.UTC(2020, 9, 23, 2, 15), 0, 1.6, 4, 0, 0, 1);
  if (!w._m) { const t = performance.now(); w._m = Object.fromEntries(PARTS.map((p) => [p.id, buildPart(p.id)])); console.warn('gear ms', performance.now() - t); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(scene, 0.02, 0.1, 1200, { position: new THREE.Vector3(0, 1.4, 0) } as any).texture; scene.environmentIntensity = 0.9; }
  if (w._r) { w._r.root.removeFromParent(); for (const p of w._r.parts()) w._m[p].group.removeFromParent(); } const g = (w._r = new Rig(w._m)); g.root.position.y = 0.035; scene.add(g.root);
  for (const i of ids) g.attach(i); g.tiltX = g.tiltZ = 0; g.polarAz = g.polarAlt = 0; g.weightPos = 0.2; if (aim) { const [az, al] = aim.map((v) => v * Math.PI / 180), s = g.solve(new THREE.Vector3(Math.sin(az) * Math.cos(al), Math.sin(al), -Math.cos(az) * Math.cos(al))); if (s) g.setAngles(s.a, s.d); } g.setCap(false); g.pose();
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.02, 3000); c.position.set(cam[0], cam[1], cam[2]); c.lookAt(look[0], look[1], look[2]); c.updateMatrixWorld(); c.layers.enable(STAR_LAYER); sky.prepare(c, { ...NAKED, pxPerRad: H / 2 / Math.tan(fov * Math.PI / 360) }, W, H); pipe.exposure = 1.7; pipe.render(scene, c, 1); return g.pointing() && [g.raTorque().toFixed(2), g.decTorque().toFixed(3), g.pointing()!.dir.toArray().map((v: number) => v.toFixed(2)).join()];
} });
