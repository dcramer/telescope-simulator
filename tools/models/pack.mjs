// Shrinks scanned models (Poly Haven, CC0) into small .glb files: fewer triangles, WebP pictures, meshopt packing.
// Needs, outside this repo: npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp
// node tools/models/pack.mjs <folder with node_modules> <folder of name/name.gltf> <out folder> [name=triangles:pictureSize ...]
import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { join, resolve } from 'node:path';
const [mods, src, out, ...jobs] = process.argv.slice(2), R = createRequire(join(resolve(mods), 'x.js')), load = (n) => import(pathToFileURL(R.resolve(n)).href);
const { NodeIO } = await load('@gltf-transform/core'), X = await load('@gltf-transform/extensions'), F = await load('@gltf-transform/functions'), MO = await load('meshoptimizer'), sharp = (await load('sharp')).default;
await MO.MeshoptSimplifier.ready; await MO.MeshoptEncoder.ready; await MO.MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(X.ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MO.MeshoptEncoder, 'meshopt.decoder': MO.MeshoptDecoder });
await Promise.all(jobs.map(async (j) => {
  const [name, o] = j.split('='), [tris, px] = o.split(':').map(Number), d = await io.read(join(src, name, name + '.gltf'));
  const count = () => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);
  const n0 = count(); await d.transform(F.dedup(), F.weld(), F.simplify({ simplifier: MO.MeshoptSimplifier, ratio: Math.min(1, tris / n0), error: 0.004 }), F.prune(),
    F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 82 }), F.meshopt({ encoder: MO.MeshoptEncoder, level: 'high' }));
  const b = await io.writeBinary(d); (await import('node:fs')).writeFileSync(join(out, name + '.glb'), b);
  const bb = (await load('@gltf-transform/core')).getBounds(d.getRoot().listScenes()[0]); console.log(name, Math.round(n0), '->', Math.round(count()), 'tris', Math.round(b.length / 1024) + ' KB', 'min', bb.min.map((v) => v.toFixed(2)).join(' '), 'max', bb.max.map((v) => v.toFixed(2)).join(' '), d.getRoot().listNodes().map((n) => n.getName()).join(',').slice(0, 120));
}));
