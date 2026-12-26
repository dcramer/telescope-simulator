import * as THREE from 'three';
import { FullScreen, pass, TONEMAP, type Pipeline } from './pipeline';
import type { Sky, SkyView } from '../sky/sky';
import { STAR_LAYER } from '../sky/sky';
import { againstSky, faintest } from '../sky/light';
import { TEXELS_PER_LD } from '../sky/speckle';

export type Flip = 'none' | 'mirror' | 'invert';
/** A tube with glass in it: a telescope with an eyepiece, a finder, or a polar scope. */
export interface Optic {
  /** 0..1: how long you have been looking without moving. Faint things show more the longer you look. */
  dwell?: number;
  aperture: number; focal: number; power: number; field: number; apparent: number; flip: Flip;
  obstruction: number; spikes: boolean;
  /** drawtube distance from perfect focus, in millimetres */
  focusError: number;
  seeing: number; uhc: boolean; moonFilter: boolean; capped: boolean; bahtinov: boolean;
  /** stray light from lamps in the yard, 0..1 */
  stray: number; adapted: number;
  /** mirrors out of line, -1..1 across the view as you see it */
  mirrors?: { x: number; y: number };
}
const RAD = Math.PI / 180;
export const limitMag = (o: Optic) => 2.3 + 5 * Math.log10(o.aperture) + Math.min(0.5, 0.35 * Math.log10(Math.max(1, o.power / 30)));

/** Radius in pixels of the out-of-focus disc: the light cone's width at the wrong distance. */
const blurPx = (o: Optic, ppr: number) => Math.abs(o.focusError) / (o.focal / o.aperture) / o.focal * ppr / 2;

export class OpticsRenderer {
  cam = new THREE.PerspectiveCamera(1, 1, 1.2, 3000);
  a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private s: THREE.WebGLRenderTarget; private sum: THREE.WebGLRenderTarget;
  /** radius of the field circle and scale of the picture, in device pixels */
  radius = 100; ppr = 1000; lean = 1; drift = new THREE.Vector2(); fade = 0;
  private fs: FullScreen; private prism = new THREE.Vector2();
  private mBlur = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uR,uObs; uniform vec2 uCol;
    void main(){ if (uR < 0.7) { gl_FragColor = texture2D(tA,vUv); return; }
      vec3 s=vec3(0.); float w=0.; for(int i=0;i<56;i++){ float t=(float(i)+.5)/56.; float r=sqrt(mix(uObs*uObs,1.,t)); float a=float(i)*2.399963; s+=min(texture2D(tA,vUv+(vec2(cos(a),sin(a))*r-uCol*(1.0-r)*0.9)*uR*uPx).rgb, 30.0); w+=1.; } gl_FragColor=vec4(s/w,1.); }`,
    { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uR: { value: 0 }, uObs: { value: 0 }, uCol: { value: new THREE.Vector2() } });
  private mSum = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tA,tS; uniform vec2 uPx,uPrism; uniform float uWob,uTime;
    void main(){ vec2 p = vUv/uPx; vec2 o = vec2(sin(p.y*0.021+uTime*6.1)+sin(p.x*0.034-uTime*7.7+p.y*0.013)+0.6*sin(p.y*0.09+uTime*13.0), cos(p.x*0.019+uTime*5.3)+cos(p.y*0.031-uTime*8.3+p.x*0.017)+0.6*cos(p.x*0.083-uTime*11.0));
      vec2 q = vUv+o*uWob*uPx*0.5, z = uPrism*uPx*0.5; vec3 c = vec3(texture2D(tA,q+z).r,texture2D(tA,q).g,texture2D(tA,q-z).b); if (uWob > 0.25) { vec2 e=uPx*uWob*0.6; c = c*0.4+0.15*(texture2D(tA,q+vec2(e.x,0.)).rgb+texture2D(tA,q-vec2(e.x,0.)).rgb+texture2D(tA,q+vec2(0.,e.y)).rgb+texture2D(tA,q-vec2(0.,e.y)).rgb); }
      gl_FragColor = vec4(c + texture2D(tS,vUv).rgb, 1.0); }`,
    { tA: { value: null }, tS: { value: null }, uPx: { value: new THREE.Vector2() }, uWob: { value: 0 }, uTime: { value: 0 }, uPrism: { value: new THREE.Vector2() } });
  private mFinal = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tA,tBloom; uniform vec2 uRes,uDrift,uFlip; uniform float uRad,uTime,uCap,uFade,uGlow,uDaz; uniform vec3 uTint; uniform vec4 uMoonP;
    ${TONEMAP}
    void main(){
      vec2 p = (vUv-0.5)*uRes; float r = length(p)/uRad; vec2 dir = p/max(length(p),1.0);
      vec2 uv = 0.5+(vUv-0.5)*uFlip; float ca = pow(min(r,1.0),4.0)*uRad*0.0022; vec2 e = dir*uFlip*ca/uRes;
      vec3 c = vec3(texture2D(tA,uv+e).r, texture2D(tA,uv).g, texture2D(tA,uv-e).b) + texture2D(tBloom,uv).rgb*0.018; c = c*(1.0-0.5*uDaz) + uDaz*vec3(0.004,0.014,0.009)*exp(-dot(p,p)/(uRad*uRad)*2.5);
      { float d = max(0.0,length(p*uFlip-uMoonP.xy)-uMoonP.z)/uRad; c += uMoonP.w*vec3(0.86,0.93,1.0)*(0.035*exp(-d*5.0)+0.004*exp(-d*0.9)); } // the Moon lights the edge of the view before it comes in
      c *= uTint*(1.0-0.22*pow(min(r,1.0),3.0))*(1.0-uCap);
      float soft = 1.6/uRad+0.004; float stop = 1.0-smoothstep(1.0-soft,1.0+soft,r);
      // your pupil never sits quite still over the exit pupil
      float bean = length((p-uDrift*uRad*1.0)/uRad); stop *= 1.0-smoothstep(1.0,1.22,bean);
      vec3 o = c*stop;
      o += uGlow*vec3(0.5,0.62,1.0)*0.004*exp(-abs(r-1.0)*uRad*0.05)*(1.0-stop);
      o += vec3(0.0009,0.001,0.0014)*(1.0-smoothstep(1.0,1.6,r))*(1.0-stop);
      vec3 d = toSRGB(eyeCurve(o)); float l = dot(d,vec3(.33));
      d += (hash12(gl_FragCoord.xy+fract(uTime)*vec2(117.0,311.0))-0.5)*mix(0.03,0.01,smoothstep(0.0,0.35,l))*(0.35+0.65*stop);
      gl_FragColor = vec4(d*(1.0-uFade),1.0);
    }`, { tA: { value: null }, tBloom: { value: null }, uRes: { value: new THREE.Vector2() }, uDrift: { value: this.drift }, uFlip: { value: new THREE.Vector2(1, 1) }, uRad: { value: 100 }, uTime: { value: 0 }, uCap: { value: 0 }, uFade: { value: 0 }, uGlow: { value: 1 }, uDaz: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uMoonP: { value: new THREE.Vector4() } });

  constructor(private pipe: Pipeline) {
    this.fs = pipe.fs;
    this.a = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.a.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const mk = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.b = mk(); this.s = mk(); this.sum = mk();
  }
  resize(w: number, h: number) { for (const t of [this.a, this.b, this.s, this.sum]) t.setSize(w, h); }

  /** Brightness and sharpness for this optic, from exit pupil and aperture. */
  /** How much the Moon in the view turns your eye down: 0 none, 1 a full Moon. */
  private dazzled(o: Optic, sky: Sky, dir?: THREE.Vector3) { if (!dir || o.capped) return 0; const m = sky.moonDir(), sep = dir.angleTo(m) / RAD, r = o.field / 2; return m.y < 0.01 ? 0 : (1 - THREE.MathUtils.smoothstep(sep, r * 0.9, r + 0.5)) * (0.8 + 0.2 * sky.moonlight) * (o.moonFilter ? 0.7 : 1); }
  exposure(o: Optic, sky: Sky, dir?: THREE.Vector3): SkyView {
    /* the Moon only turns your eye down when a lens gathers its light. A dot or rings on plain glass change nothing. */ const daz = this.dazzled(o, sky, dir) * (o.power === 1 ? 0 : THREE.MathUtils.clamp((o.power - 4) / 26, 0.12, 1)), down = 1 - 0.985 * daz;
    const ep = o.aperture / o.power, k = Math.pow(Math.min(ep, 7) / 5, 1.35);
    const fwhm = Math.hypot(116 / o.aperture, o.power > 15 ? o.seeing : 0.5) / 3600 * RAD * this.ppr;
    const moonDim = o.moonFilter ? 0.22 : 1, uhcSky = o.uhc ? 0.3 : 1;
    const blur = blurPx(o, this.ppr), ld = 0.55e-3 / o.aperture * this.ppr, speck = o.power > 15 && !o.bahtinov && fwhm > 3 * this.pipe.h / 1050 ? ld / TEXELS_PER_LD : 0, view = 1.25 * k * moonDim * down;
    const bright = THREE.MathUtils.clamp(Math.pow(ep / 1.5, 0.55), 0.35, 1.25);
    return {
      pxPerRad: this.ppr, limit: o.power === 1 ? sky.light.faintest + 0.25 - (1 - o.adapted) * 2.6 - daz * 3 : Math.min(limitMag(o), faintest(sky.light.sqm - 5 * Math.log10(Math.min(ep, 7) / 7)) + 5 * Math.log10(o.aperture / Math.max(7, 7 * ep / 7)) - 0.4) - (1 - o.adapted) * 1.2 - daz * 3 - (o.moonFilter ? 1.7 : 0) - (o.uhc ? 0.9 : 0) - (o.bahtinov ? 1.1 : 0), starGain: (speck ? 0.085 : o.power === 1 ? 0.072 : 0.105) * againstSky(sky.light.sqm - 5 * Math.log10(Math.min(ep, 7) / 7)), gamma: speck ? 0.6 : o.power === 1 ? 0.67 : 0.54, speck, cap: speck ? 900 : 60, prism: [this.prism.x, -this.prism.y], res: Math.hypot(116 / o.aperture, o.power > 15 ? o.seeing : 0.5, 60 / o.power) / 3600 * RAD,
      psf: Math.max(0.55, (o.power === 1 ? 0.46 : 0.5) * this.pipe.h / 1050, fwhm * 0.40), halo: 0.9 * this.pipe.h / 1050, mirrorX: o.mirrors ? o.mirrors.x * (o.flip === 'none' ? 1 : -1) : 0, mirrorY: o.mirrors ? -o.mirrors.y * (o.flip === 'invert' ? -1 : 1) : 0, defocus: o.bahtinov ? 0 : blur, bahtinov: o.bahtinov ? 1 : 0, focusShift: THREE.MathUtils.clamp(Math.sign(o.focusError) * blur * 4.5, -60 * this.pipe.h / 1050, 60 * this.pipe.h / 1050), obstruction: o.obstruction, spikes: o.spikes ? this.pipe.h / 1050 : 0, jitter: speck ? 0 : Math.min(3 * this.pipe.h / 1050, o.seeing * 0.22 / 3600 * RAD * this.ppr), twinkle: 0.35,
      sky: (o.power === 1 ? 0.55 * againstSky(sky.light.sqm) ** 0.6 : 1.25 * k) * uhcSky * moonDim * down, milky: (o.power === 1 ? 1.1 * (0.25 + 0.75 * o.adapted) : 0.7 * view) * uhcSky, deep: view * Math.max(1, (5 / ep) ** 0.5) * (1 + 0.35 * (o.dwell ?? 0)) * (0.35 + 0.65 * o.adapted), planet: 1.0 * bright, moon: 1.25 * Math.pow(bright, 0.3) * moonDim * uhcSky, uhc: o.uhc ? 1 : 0, colour: THREE.MathUtils.clamp((o.aperture - 100) / 250, 0.05, 1), dark: 1, depth: THREE.MathUtils.clamp(0.25 + (o.aperture - 80) / 500 + 0.4 * (o.dwell ?? 0) - (1 - o.adapted) * 0.4, 0, 1),
    };
  }

  /** Points the internal camera. `eye` is the world position of the objective. */
  aim(o: Optic, eye: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3) {
    const h = this.pipe.h;
    // true magnification: 8x is drawn exactly 8 times the size your eye sees it (62 degrees from top to bottom)
    this.ppr = o.power * h / 2 / Math.tan(31 * RAD) * this.lean; this.radius = o.power === 1 ? h * 9 : this.ppr * o.field * RAD / 2; // you see all round a finder that does not magnify
    this.cam.position.copy(eye); this.cam.up.copy(up); this.cam.lookAt(eye.clone().add(dir));
    this.cam.fov = 2 * Math.atan(h / 2 / this.ppr) / RAD; this.cam.aspect = this.pipe.w / h; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }

  render(scene: THREE.Scene, sky: Sky, o: Optic, dir: THREE.Vector3, time: number) {
    { // low in the sky the air works like a prism: blue on top, red below
      const up = new THREE.Vector3(0, 1, 0).transformDirection(this.cam.matrixWorldInverse), n = Math.hypot(up.x, up.y) || 1, a = o.power > 15 ? Math.min(3, Math.sqrt(Math.max(0, 1 - dir.y * dir.y)) / Math.max(dir.y, 0.1)) * 0.9 / 3600 * RAD * this.ppr : 0; this.prism.set(up.x / n * a, up.y / n * a); }
    const r = this.pipe.r, w = this.pipe.w, h = this.pipe.h, v = this.exposure(o, sky, dir);
    const eq = dir.clone().applyMatrix4(sky.eph.rot.clone().transpose());
    sky.prepare(this.cam, v, w, h, eq, Math.min(5, o.field / 2 * Math.max(1, w / 2 / this.radius)));
    if (v.speck) sky.speckle.build(o.aperture, o.obstruction, o.spikes, 111 / (o.seeing * Math.max(0.15, dir.y) ** -0.6));
    this.cam.layers.set(0); r.setRenderTarget(this.a); r.clear(); if (!o.capped) r.render(scene, this.cam);
    this.mBlur.uniforms.tA.value = this.a.texture; this.mBlur.uniforms.uPx.value.set(1 / w, 1 / h); this.mBlur.uniforms.uR.value = blurPx(o, this.ppr) + Math.hypot(v.mirrorX!, v.mirrorY!) * 3 / 3600 * RAD * this.ppr; this.mBlur.uniforms.uCol.value.set(v.mirrorX!, -v.mirrorY!); this.mBlur.uniforms.uObs.value = o.obstruction;
    this.fs.draw(this.mBlur, this.b);
    this.cam.layers.set(STAR_LAYER); sky.depth(this.a.depthTexture); r.setRenderTarget(this.s); r.setClearColor(0, 1); r.clear();
    const bg = scene.background; scene.background = null; if (!o.capped) r.render(scene, this.cam); scene.background = bg; sky.depth(null);
    const m = this.mSum.uniforms; m.tA.value = this.b.texture; m.tS.value = this.s.texture; m.uPx.value.set(1 / w, 1 / h); m.uWob.value = o.power > 15 ? Math.min(2.2 * h / 1050, o.seeing * 0.16 / 3600 * RAD * this.ppr) : 0; m.uTime.value = time % 1000; m.uPrism.value.copy(this.prism);
    this.fs.draw(this.mSum, this.sum);
    const u = this.mFinal.uniforms; u.tBloom.value = this.pipe.bloom(this.sum.texture); u.tA.value = this.sum.texture; u.uRes.value.set(w, h); u.uRad.value = this.radius; u.uTime.value = time; u.uCap.value = o.capped ? 1 : 0; u.uFade.value = this.fade; u.uDaz.value = this.pipe.dazzle;
    { const b = sky.eph.bodies.get('Moon')!, m = sky.eph.toWorld(b.dir), q = m.clone().transformDirection(this.cam.matrixWorldInverse), near = -q.z > 0.99 && m.y > 0.02 && !o.capped; u.uMoonP.value.set(near ? q.x / -q.z * this.ppr : 0, near ? q.y / -q.z * this.ppr : 0, b.radius * this.ppr, near ? sky.moonlight * (o.moonFilter ? 0.25 : 1) * (o.power === 1 ? 0.12 : 1) * THREE.MathUtils.smoothstep(-q.z, 0.99, 0.9985) : 0); }
    // a camera already shows the sky right way round, so only the optics' own flips are applied
    u.uFlip.value.set(o.flip === 'none' ? 1 : -1, o.flip === 'invert' ? -1 : 1); u.uTint.value.set(o.uhc ? 0x9fffe8 : 0xffffff);
    this.fs.draw(this.mFinal, null);
  }
}
