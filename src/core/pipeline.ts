import * as THREE from 'three';

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class FullScreen {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  constructor(private r: THREE.WebGLRenderer) { this.quad.frustumCulled = false; this.scene.add(this.quad); }
  draw(m: THREE.Material, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }
}
export const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const rt = (type: THREE.TextureDataType = THREE.HalfFloatType) =>
  new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

export const TONEMAP = /* glsl */ `
vec3 agx(vec3 c){
  const mat3 inM = mat3(0.856627153315983,0.137318972929847,0.11189821299995,0.0951212405381588,0.761241990602591,0.0767994186031903,0.0482516061458583,0.101439036467562,0.811302368396859);
  const mat3 outM = mat3(1.1271005818144368,-0.1413297634984383,-0.14132976349843826,-0.11060664309660323,1.157823702216272,-0.11060664309660294,-0.016493938717834573,-0.016493938717834257,1.2519364065950405);
  const mat3 to2020 = mat3(0.6274,0.0691,0.0164,0.3293,0.9195,0.0880,0.0433,0.0113,0.8956);
  const mat3 from2020 = mat3(1.6605,-0.1246,-0.0182,-0.5876,1.1329,-0.1006,-0.0728,-0.0083,1.1187);
  c = inM * (to2020 * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c*c, x4 = x2*x2;
  c = 15.5*x4*x2 - 40.14*x4*c + 31.96*x4 - 6.868*x2*c + 0.4298*x2 + 0.1191*c - 0.00232;
  // a little more punch than stock AgX, which reads flat at night
  float l = dot(c, vec3(0.2126,0.7152,0.0722));
  c = l + 1.16 * (pow(max(c, 0.0), vec3(1.07)) - l) ;
  c = outM * max(c, 0.0);
  c = pow(max(c, 0.0), vec3(2.2));
  return clamp(from2020 * c, 0.0, 1.0);
}
// the eyepiece needs a curve that keeps star colour and never crushes faint light
vec3 eyeCurve(vec3 c){ float l = max(max(c.r,c.g),max(c.b,1e-5)), m = 1.0-exp(-l*1.15); return mix(c*m/l, vec3(m), smoothstep(1.2,9.0,l)*0.75); }
vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,1e-5), vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
`;

export const OUTLINE_LAYER = 5;
/** HDR scene render, contact shadows, bloom and the night-vision grade. */
export class Pipeline {
  fs: FullScreen;
  main: THREE.WebGLRenderTarget;
  private aoA = rt(THREE.UnsignedByteType); private aoB = rt(THREE.UnsignedByteType);
  private mips = Array.from({ length: 6 }, () => rt()); private ups = Array.from({ length: 5 }, () => rt());
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  w = 4; h = 4;
  exposure = 1; purkinje = 0; dazzle = 0; fadeOut = 0; vignette = 1; ao = true; aperture = 0;
  private mAO = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tD; uniform mat4 uInvP; uniform vec2 uRes; uniform float uScale;
    vec3 vp(vec2 uv){ vec4 p = uInvP * vec4(vec3(uv, texture2D(tD, uv).r)*2.0-1.0, 1.0); return p.xyz/p.w; }
    void main(){
      float d = texture2D(tD, vUv).r; if (d > 0.9999) { gl_FragColor = vec4(1.0); return; }
      vec3 p = vp(vUv); if (-p.z > 40.0) { gl_FragColor = vec4(1.0); return; }
      vec2 px = 1.0/uRes;
      vec3 r = vp(vUv+vec2(px.x,0.))-p, l = p-vp(vUv-vec2(px.x,0.)), u = vp(vUv+vec2(0.,px.y))-p, b = p-vp(vUv-vec2(0.,px.y));
      vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b));
      float R = 0.35, a = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))))*6.2831, occ = 0.0;
      float rad = min(uScale*R/-p.z, 0.12);
      for (int i=0;i<14;i++){
        float t = (float(i)+0.5)/14.0; float an = a + float(i)*2.39996;
        vec2 o = vec2(cos(an), sin(an))*sqrt(t)*rad*vec2(uRes.y/uRes.x,1.0);
        vec3 v = vp(vUv+o)-p; float vv = dot(v,v);
        occ += max(0.0, dot(v,n)-0.012*-p.z*0.25)/(vv+0.004) * max(0.0, 1.0-vv/(R*R));
      }
      gl_FragColor = vec4(vec3(clamp(1.0 - occ*R*1.1/14.0*1.8, 0.0, 1.0)), 1.0);
    }`, { tD: { value: null }, uInvP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uScale: { value: 1 } });
  private mBlur = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx;
    void main(){ float s=0.; for(int y=-2;y<2;y++) for(int x=-2;x<2;x++) s += texture2D(tA, vUv+(vec2(x,y)+0.5)*uPx).r; gl_FragColor = vec4(vec3(s/16.),1.); }`,
    { tA: { value: null }, uPx: { value: new THREE.Vector2() } });
  private mDown = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst;
    vec3 s(vec2 o){ vec3 c = min(texture2D(tA, vUv+o*uPx).rgb, 40.0); return uFirst > 0.5 ? c/(1.0+dot(c, vec3(.33))*0.3) : c; }
    void main(){
      vec3 c = s(vec2(0.))*0.125 + (s(vec2(-2,2))+s(vec2(2,2))+s(vec2(-2,-2))+s(vec2(2,-2)))*0.03125
        + (s(vec2(0,2))+s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2)))*0.0625 + (s(vec2(-1,1))+s(vec2(1,1))+s(vec2(-1,-1))+s(vec2(1,-1)))*0.125;
      gl_FragColor = vec4(c, 1.0);
    }`, { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private mUp = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tA, tB; uniform vec2 uPx;
    vec3 s(float x, float y){ return texture2D(tA, vUv+vec2(x,y)*uPx).rgb; }
    void main(){
      vec3 c = (s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.)+2.*(s(0.,1.)+s(0.,-1.)+s(1.,0.)+s(-1.,0.))+4.*s(0.,0.))/16.;
      gl_FragColor = vec4(texture2D(tB, vUv).rgb + c, 1.0);
    }`, { tA: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() } });
  private mFinal = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tC, tBloom, tAO, tMask; uniform float uLine; uniform float uExp, uBloom, uTime, uPurk, uFade, uVig, uDaz; uniform vec2 uRes;
    ${TONEMAP}
    void main(){
      vec3 c = texture2D(tC, vUv).rgb * mix(0.25, 1.0, texture2D(tAO, vUv).r);
      vec3 soft = texture2D(tBloom, vUv).rgb / 5.0; c = mix(c, soft, uBloom) * uExp * (1.0-0.55*uDaz);
      // rods take over in the dark: colour drains and shifts blue
      float l = dot(c, vec3(0.16,0.6,0.32)); float dark = uPurk*(1.0-smoothstep(0.02,0.35,l));
      c = mix(c, l*vec3(0.78,0.95,1.3), dark*0.55);
      vec2 q = (vUv-0.5)*vec2(uRes.x/uRes.y,1.0); c *= mix(1.0, 1.0-smoothstep(0.35,1.15,length(q))*0.5, uVig);
      // the burnt-in ghost of a bright lamp
      c = mix(c, c*0.55+vec3(0.006,0.020,0.013), uDaz*0.8*exp(-dot(q,q)*5.5));
      c = toSRGB(agx(c));
      float g = hash12(gl_FragCoord.xy + fract(uTime)*vec2(311.7,173.3)) - 0.5;
      c += g*mix(0.035, 0.012, smoothstep(0.0,0.4,l*2.0));
      if (uLine > 0.01) { float m0 = texture2D(tMask, vUv).r, e = 0.0; vec2 o = 1.7*max(1.0,uRes.y/1080.0)/uRes; for (int i=0;i<12;i++){ float a = float(i)*0.5236; e = max(e, texture2D(tMask, vUv+vec2(cos(a),sin(a))*o).r); } c = mix(c, vec3(1.0,0.93,0.78), clamp(e-m0,0.0,1.0)*uLine*0.9); }
      gl_FragColor = vec4(c*(1.0-uFade), 1.0);
    }`, { tC: { value: null }, tBloom: { value: null }, tAO: { value: null }, tMask: { value: null }, uLine: { value: 0 }, uExp: { value: 1 }, uBloom: { value: 0.1 }, uTime: { value: 0 }, uPurk: { value: 0 }, uFade: { value: 0 }, uVig: { value: 1 }, uDaz: { value: 0 }, uRes: { value: new THREE.Vector2() } });

  /** Object to draw a thin outline around, if any. */
  outline: THREE.Object3D[] = []; private mask = new THREE.WebGLRenderTarget(4, 4, { samples: 4 }); private maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }); private glow = 0;
  private drawMask(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const layers = cam.layers.mask, bg = scene.background; for (const o of this.outline) o.traverse((c) => c.layers.enable(OUTLINE_LAYER));
    cam.layers.set(OUTLINE_LAYER); scene.overrideMaterial = this.maskMat; scene.background = null; const auto = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.mask); this.r.setClearColor(0, 1); this.r.clear(); if (this.outline.length) this.r.render(scene, cam);
    scene.overrideMaterial = null; scene.background = bg; cam.layers.mask = layers; this.r.shadowMap.autoUpdate = auto; for (const o of this.outline) o.traverse((c) => c.layers.disable(OUTLINE_LAYER));
  }
  constructor(public r: THREE.WebGLRenderer) {
    this.fs = new FullScreen(r);
    this.black.needsUpdate = true;
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  }
  setSamples(n: number) { this.main.samples = n; this.main.dispose(); }
  resize(w: number, h: number) {
    this.w = w; this.h = h; this.main.setSize(w, h); this.mask.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.aoA.setSize(hw, hh); this.aoB.setSize(hw, hh);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  /** Runs the bloom chain on any HDR texture and returns the result. */
  bloom(src: THREE.Texture, w = this.w, h = this.h) {
    let t = src, pw = w, ph = h;
    this.mips.forEach((m, i) => {
      this.mDown.uniforms.tA.value = t; this.mDown.uniforms.uPx.value.set(1 / pw, 1 / ph); this.mDown.uniforms.uFirst.value = i ? 0 : 1;
      this.fs.draw(this.mDown, m); t = m.texture; pw = m.width; ph = m.height;
    });
    for (let i = 4; i >= 0; i--) {
      this.mUp.uniforms.tA.value = t; this.mUp.uniforms.tB.value = this.mips[i].texture; this.mUp.uniforms.uPx.value.set(1 / pw, 1 / ph);
      this.fs.draw(this.mUp, this.ups[i]); t = this.ups[i].texture; pw = this.ups[i].width; ph = this.ups[i].height;
    }
    return t;
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const r = this.r;
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    let ao: THREE.Texture | null = null;
    if (this.ao) {
      const u = this.mAO.uniforms;
      u.tD.value = this.main.depthTexture; u.uInvP.value.copy(cam.projectionMatrixInverse); u.uRes.value.set(this.aoA.width, this.aoA.height);
      u.uScale.value = 0.5 / Math.tan(cam.fov * Math.PI / 360);
      this.fs.draw(this.mAO, this.aoA);
      this.mBlur.uniforms.tA.value = this.aoA.texture; this.mBlur.uniforms.uPx.value.set(1 / this.aoA.width, 1 / this.aoA.height);
      this.fs.draw(this.mBlur, this.aoB); ao = this.aoB.texture;
    }
    if (this.outline.length) this.drawMask(scene, cam); this.glow += ((this.outline.length ? 1 : 0) - this.glow) * (this.outline.length ? 0.35 : 1);
    const u = this.mFinal.uniforms; u.tMask.value = this.mask.texture; u.uLine.value = this.glow;
    u.tBloom.value = this.bloom(this.main.texture);
    u.tC.value = this.main.texture; u.tAO.value = ao ?? this.white();
    u.uExp.value = this.exposure; u.uTime.value = time; u.uPurk.value = this.purkinje; u.uFade.value = this.fadeOut; u.uDaz.value = this.dazzle; u.uVig.value = this.vignette; u.uRes.value.set(this.w, this.h);
    this.fs.draw(this.mFinal, null);
  }
  private _white?: THREE.DataTexture;
  private white() { if (!this._white) { this._white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this._white.needsUpdate = true; } return this._white; }
}
