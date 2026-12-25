import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTex } from '../core/kit';
import { fbm, rng } from '../core/noise';
import { LAWN, traced } from './traced';

export const wind = { value: 0 };
const WIND = /* glsl */ `uniform float uTime; vec2 gust(vec2 p){ float g = sin(p.x*0.35+uTime*0.9)+sin(p.y*0.27+uTime*0.7+p.x*0.1); return vec2(g*0.5+0.3*sin(uTime*2.3+p.x*2.1+p.y*1.3), 0.4*sin(uTime*1.7+p.y*1.9+p.x)); }`;

/** Instanced blades in 3 m chunks, thinned with distance. */
export class Grass {
  group = new THREE.Group(); private chunks: { m: THREE.Mesh; n: number; c: THREE.Vector2 }[] = [];
  constructor(isLawn: (x: number, z: number) => boolean, x0: number, x1: number, z0: number, z1: number) {
    const SEG = 3, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= SEG; i++) { const t = i / SEG, w = 1 - t * t; if (i < SEG) pos.push(-w, t, 0, w, t, 0); else pos.push(0, 1, 0); }
    for (let i = 0; i < SEG - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } idx.push(SEG * 2 - 2, SEG * 2 - 1, SEG * 2);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = wind; s.uniforms.uEyeG = this.eye;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aA; attribute vec4 aB; uniform vec3 uEyeG; varying vec3 vG; varying float vTip; ${WIND} ${LAWN}`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normalize(vec3(sin(aA.z)*0.2*position.x + 0.08*sin(aB.x*40.0), 1.0, cos(aA.z)*0.2*position.x));`)
        .replace('#include <begin_vertex>', `float t = position.y, far = distance(aA.xy, uEyeG.xz), fat = 1.0+clamp((far-1.5)*0.32,0.0,3.4); vTip = t; vec2 dir = vec2(cos(aA.z), sin(aA.z)); vec2 g = gust(aA.xy)*0.035*aA.w*12.0;
          vec3 transformed = vec3(aA.x,0.0,aA.y) + vec3(dir.x,0.0,dir.y)*position.x*aB.y*fat + vec3(0.0,t*aA.w,0.0);
          vec2 lean = vec2(-dir.y,dir.x)*aB.z*aA.w + g*0.3; transformed.xz += lean*t*t; transformed.y -= length(lean)*0.35*t*t;
          vec3 tip = mix(vec3(0.115,0.205,0.052),vec3(0.19,0.24,0.08),aB.x); tip *= 0.85+0.3*fract(aB.y*91731.0); vG = mix(vec3(0.05,0.078,0.022), tip, smoothstep(0.0,0.7,t)); vG = mix(vG, vec3(0.082,0.142,0.038), smoothstep(3.0,14.0,far)*0.75); vG *= lawnTone(aA.xy);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vG;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); // blades light the same from both sides
      traced(s);
    };
    const r = rng(5), S = 2, per = 1500;
    for (let cx = x0; cx < x1; cx += S) for (let cz = z0; cz < z1; cz += S) {
      const A: number[] = [], B: number[] = [];
      for (let i = 0; i < per * S * S; i++) {
        const x = cx + r() * S, z = cz + r() * S; if (!isLawn(x, z)) continue;
        const patch = fbm((x + 40) / 80, (z + 40) / 80, 24, 24, 3, 2);
        A.push(x, z, r() * Math.PI * 2, (0.034 + 0.03 * r()) * (0.75 + patch * 0.6)); B.push(Math.min(1, Math.max(0, patch * 1.3 - 0.45 + (r() - 0.5) * 0.5)), 0.0017 + r() * 0.0013, 0.25 + r() * 0.8, 0);
      }
      if (!A.length) continue;
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0), 3)); g.setIndex(idx);
      g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx + S / 2, 0, cz + S / 2), S * 0.75);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.group.add(m); this.chunks.push({ m, n: A.length / 4, c: new THREE.Vector2(cx + S / 2, cz + S / 2) });
    }
  }
  private eye = { value: new THREE.Vector3() };
  update(p: THREE.Vector3, density: number) {
    this.eye.value.copy(p);
    for (const { m, n, c } of this.chunks) { const d = Math.hypot(p.x - c.x, p.z - c.y); (m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(n * density * THREE.MathUtils.clamp(1 / (1 + Math.max(0, d - 1.8) * 0.42), 0.09, 1)); }
  }
}

/** `round` lights a leaf as part of the whole crown, from a point this far up the tree, so a tree looks solid instead of like loose cards. */
function sway(mat: THREE.Material, amp: number, round = false) {
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += reflectedLight.indirectDiffuse*0.35;');
    s.uniforms.uTime = wind; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}`)
      .replace('#include <project_vertex>', `vec4 mvPosition = vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix*mvPosition;\n#endif\nvec2 gg = gust(mvPosition.xz*0.6+mvPosition.y); mvPosition.xz += gg*${amp.toFixed(3)}*uv.y;\nmvPosition = modelViewMatrix*mvPosition; gl_Position = projectionMatrix*mvPosition;`);
    if (round) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalMatrix*mix(normalize(crown),normalize(mat3(instanceMatrix)*objectNormal),0.28));');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    }
    traced(s);
  };
  if (round) mat.customProgramCacheKey = () => 'crown' + amp;
}
const leafTex = () => canvasTex(256, 256, (c) => {
  const r = rng(8); c.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 100, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 13 + r() * 12, g = 58 + r() * 62;
    c.save(); c.translate(x, y); c.rotate(r() * 6.28); c.fillStyle = `rgb(${g * (0.7 + r() * 0.16) | 0},${g | 0},${g * 0.46 | 0})`; c.beginPath(); c.moveTo(0, -l); c.quadraticCurveTo(l * 0.62, -l * 0.1, 0, l); c.quadraticCurveTo(-l * 0.62, -l * 0.1, 0, -l); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.moveTo(0, -l); c.lineTo(0, l); c.stroke(); c.restore();
  }
});
const needleTex = () => canvasTex(256, 256, (c) => {
  const r = rng(4); c.clearRect(0, 0, 256, 256); c.lineCap = 'round';
  const twig = (x: number, y: number, a: number, L: number, w: number) => {
    const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; c.strokeStyle = '#2c2116'; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
    for (let i = 0; i < L * 1.5; i++) { const t = i / (L * 1.5), px = x + (ex - x) * t, py = y + (ey - y) * t, s = r() < 0.5 ? 1 : -1, b = a + s * (0.7 + r() * 0.5), l = 9 + r() * 9, g = 45 + r() * 55; c.strokeStyle = `rgb(${g * 0.55 | 0},${g | 0},${g * 0.6 | 0})`; c.lineWidth = 1.7; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); c.stroke(); }
  };
  twig(128, 254, -Math.PI / 2, 240, 4);
  for (let i = 0; i < 11; i++) { const y = 235 - i * 20, L = 108 * (1 - i / 13) * (0.75 + r() * 0.3); twig(128, y, -Math.PI / 2 - 0.95, L, 2); twig(128, y, -Math.PI / 2 + 0.95, L, 2); }
});

export class Trees {
  group = new THREE.Group();
  private leafMat = new THREE.MeshLambertMaterial({ map: leafTex(), alphaTest: 0.45, side: THREE.DoubleSide });
  private needleMat = new THREE.MeshLambertMaterial({ map: needleTex(), alphaTest: 0.4, side: THREE.DoubleSide });
  constructor(private bark: THREE.Material) { sway(this.leafMat, 0.05, true); sway(this.needleMat, 0.04); }

  leafy(x: number, z: number, h: number, seed: number, density = 1) {
    const r = rng(seed), wood: THREE.BufferGeometry[] = [], tips: THREE.Vector3[] = [];
    const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, rad: number, lvl: number) => {
      const n = lvl > 2 ? 2 : 4; let a = p.clone(), dir = d.clone(), ra = rad;
      for (let i = 0; i < n; i++) {
        dir.add(new THREE.Vector3((r() - 0.5) * 0.32, (r() - 0.35) * 0.2, (r() - 0.5) * 0.32)).normalize();
        const b = a.clone().addScaledVector(dir, len / n), rb = rad * (1 - 0.42 * (i + 1) / n);
        const g = new THREE.CylinderGeometry(rb, ra, a.distanceTo(b) * 1.04, lvl > 1 ? 5 : 9, 1, true); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(ra * 12)), uv.getY(k) * len / n * 0.8);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); wood.push(g);
        if (lvl >= 2) tips.push(b.clone());
        a = b; ra = rb;
      }
      if (lvl >= 4) return;
      const kids = lvl === 0 ? 5 : 3;
      for (let i = 0; i < kids; i++) {
        const az = (i / kids) * 6.28 + r() * 1.2, tilt = 0.45 + r() * 0.45, q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        grow(a.clone().addScaledVector(d, -len * r() * (lvl === 0 ? 0.35 : 0.25)), new THREE.Vector3(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt)).applyQuaternion(q), len * (0.62 + r() * 0.16), ra * 0.72, lvl + 1);
      }
    };
    grow(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 1, 0), h * 0.32, h * 0.026, 0);
    const trunk = new THREE.Mesh(mergeGeometries(wood), this.bark); trunk.castShadow = true; trunk.receiveShadow = true;
    const n = Math.floor(tips.length * 2.6 * density), card = new THREE.PlaneGeometry(1, 1), mid = tips.reduce((v, t) => v.add(t), new THREE.Vector3()).divideScalar(tips.length), far = Math.max(...tips.map((t) => t.distanceTo(mid))), out = new Float32Array(n * 3), at = new THREE.Vector3(), im = new THREE.InstancedMesh(card, this.leafMat, n), m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const t = tips[Math.floor(r() * tips.length)], s = h * (0.075 + r() * 0.06);
      at.set(t.x + (r() - 0.5) * 0.7, t.y + (r() - 0.5) * 0.6, t.z + (r() - 0.5) * 0.7); m.compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m);
      at.sub(mid); at.toArray(out, i * 3); const deep = 0.5 + 0.75 * Math.min(1, at.length() / far) ** 1.6 * (at.y < 0 ? 0.75 : 1); c.setHSL(0.2 + r() * 0.08, 0.2, (0.5 + r() * 0.24) * deep); im.setColorAt(i, c);
    }
    card.setAttribute('crown', new THREE.InstancedBufferAttribute(out, 3));
    im.castShadow = true; im.receiveShadow = true; const o = new THREE.Group(); o.add(trunk, im); o.position.set(x, 0, z); this.group.add(o);
  }
  conifer(x: number, z: number, h: number, seed: number) {
    const r = rng(seed), o = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02, h * 0.02, h, 7).translate(0, h / 2, 0), this.bark); t.castShadow = true;
    const card = new THREE.PlaneGeometry(1, 1, 1, 3).translate(0, 0.5, 0); { const p = card.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.28 * p.getY(i) ** 2 + 0.12 * Math.abs(p.getX(i))); card.computeVertexNormals(); }
    const L = Math.floor(h * 3.1), per = 9, im = new THREE.InstancedMesh(card, this.needleMat, L * per), m = new THREE.Matrix4(), c = new THREE.Color(); let k = 0;
    for (let i = 0; i < L; i++) for (let j = 0; j < per; j++) {
      const f = i / L, y = h * (0.07 + 0.93 * f) + (r() - 0.5) * 0.25, s = h * 0.27 * Math.pow(1 - f, 0.85) * (0.75 + r() * 0.45) + 0.2, a = j / per * 6.28 + i * 0.7 + r() * 0.5;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.72 - f * 0.75 + (r() - 0.5) * 0.2, 0, 0))); m.compose(new THREE.Vector3(0, y, 0), q, new THREE.Vector3(s * 0.85, s, s)); im.setMatrixAt(k, m); c.setScalar(0.65 + r() * 0.6); im.setColorAt(k++, c);
    }
    im.castShadow = true; im.receiveShadow = true; o.add(t, im); o.position.set(x, 0, z); this.group.add(o);
  }
  bush(x: number, z: number, s: number, seed: number) {
    const r = rng(seed), n = 130, out = new Float32Array(n * 3), card = new THREE.PlaneGeometry(1, 1), im = new THREE.InstancedMesh(card, this.leafMat, n), m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3(r() - 0.5, r() * 0.9, r() - 0.5).normalize().multiplyScalar(s * (0.55 + 0.45 * r())), k = s * 0.62; m.compose(new THREE.Vector3(v.x, Math.abs(v.y) * 0.95 + 0.05, v.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(k, k, k)); im.setMatrixAt(i, m); v.toArray(out, i * 3); c.setHSL(0.25, 0.22, 0.26 + r() * 0.22); im.setColorAt(i, c); }
    card.setAttribute('crown', new THREE.InstancedBufferAttribute(out, 3)); im.castShadow = im.receiveShadow = true; im.position.set(x, 0, z); this.group.add(im);
  }
}
