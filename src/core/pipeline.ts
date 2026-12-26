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

export const OUTLINE_LAYER = 5; const FRONT_LAYER = 6;
/** How many lamps can glow in the air at once. */
export const AIR = 12;
/** HDR scene render, contact shadows, bloom and the night-vision grade. */
export class Pipeline {
  fs: FullScreen;
  main: THREE.WebGLRenderTarget;
  private aoA = rt(); private aoB = rt();
  private mips = Array.from({ length: 6 }, () => rt()); private ups = Array.from({ length: 5 }, () => rt());
  private black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  w = 4; h = 4;
  exposure = 1; purkinje = 0; dazzle = 0; fadeOut = 0; vignette = 1; ao = true; aperture = 0;
  /** Contact shadows: looks along six directions for the horizon above each surface. */
  private mAO = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tD; uniform mat4 uInvP; uniform vec2 uRes; uniform float uScale;
    float dz(vec2 uv){ return texture2D(tD, uv).r; }
    vec3 vp(vec2 uv, float d){ vec4 p = uInvP * vec4(vec3(uv, d)*2.0-1.0, 1.0); return p.xyz/p.w; }
    vec3 vp(vec2 uv){ return vp(uv, dz(uv)); }
    void main(){
      float d = dz(vUv); if (d > 0.99999) { gl_FragColor = vec4(1.0,1.0,1.0,1.0); return; }
      vec3 p = vp(vUv, d); float z = -p.z; if (z > 45.0) { gl_FragColor = vec4(1.0,1.0,1.0,1.0); return; }
      vec2 px = 1.0/uRes;
      vec3 r = vp(vUv+vec2(px.x,0.))-p, l = p-vp(vUv-vec2(px.x,0.)), u = vp(vUv+vec2(0.,px.y))-p, b = p-vp(vUv-vec2(0.,px.y));
      vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b)), v = normalize(-p);
      float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))));
      float R = 0.7, rad = min(uScale*R/z, 0.16), occ = 0.0;
      // surfaces seen edge-on have unreliable depth, so they need more slack before they count as occluded
      float slack = 0.03 + 0.10*(1.0-clamp(dot(n,v),0.0,1.0)) + z*0.006;
      for (int i=0;i<6;i++){
        float an = (float(i)+ign)*1.0471976; vec2 dir = vec2(cos(an)*uRes.y/uRes.x, sin(an)); float h = slack;
        for (int j=0;j<4;j++){
          float t = (float(j)+fract(ign*7.31+float(i)*0.618))/4.0; vec2 q = vUv+dir*rad*(t*t*0.94+0.06); vec3 w = vp(q)-p; float L = length(w);
          float s = dot(w,n)/max(L,1e-4); h = max(h, mix(slack, s, 1.0-smoothstep(R*0.35,R,L)));
        }
        occ += (h-slack)/(1.0-slack);
      }
      gl_FragColor = vec4(clamp(1.0-occ/6.0*1.15,0.0,1.0), clamp(z/45.0,0.0,1.0), 0.0, 1.0);
    }`, { tD: { value: null }, uInvP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uScale: { value: 1 } });
  private mBlur = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx;
    void main(){ vec2 c = texture2D(tA, vUv).rg; float s = c.r, w = 1.0;
      for (int i=-4;i<=4;i++) { if (i==0) continue; vec2 q = texture2D(tA, vUv+uPx*float(i)).rg; float k = exp(-float(i*i)*0.09)*max(0.0,1.0-abs(q.g-c.g)/(0.0012+c.g*0.05)); s += q.r*k; w += k; }
      gl_FragColor = vec4(s/w, c.g, 0.0, 1.0); }`,
    { tA: { value: null }, uPx: { value: new THREE.Vector2() } });
  /** Light hanging in the damp night air around each lamp, and a thin haze that separates near from far. */
  private mAir = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tD; uniform mat4 uInvP, uCam; uniform vec3 uEye; uniform vec3 uP[${AIR}]; uniform vec3 uC[${AIR}]; uniform vec3 uHaze; uniform float uFar;
    void main(){
      float d = texture2D(tD, vUv).r; vec4 q = uInvP*vec4(vec3(vUv,d)*2.0-1.0,1.0); vec3 vq = q.xyz/q.w; float T = d>0.99999 ? 60.0 : min(length(vq),60.0); vec3 dir = normalize(mat3(uCam)*normalize(vq)), c = vec3(0.0);
      for (int i=0;i<${AIR};i++) { if (uC[i].r+uC[i].g < 1e-4) continue; vec3 o = uEye-uP[i]; float b = dot(dir,o), h = sqrt(max(dot(o,o)-b*b,0.0012)); c += uC[i]*(atan((T+b)/h)-atan(b/h))/h*exp(-h*0.35); }
      // haze pools near the ground
      float y0 = uEye.y, y1 = uEye.y+dir.y*T, k = 0.55, m = abs(dir.y)<1e-3 ? exp(-k*max(y0,0.0))*T : (exp(-k*max(y0,0.0))-exp(-k*max(y1,0.0)))/(k*dir.y); float f = d>0.99999 ? 0.0 : 1.0-exp(-max(m,0.0)*uFar);
      gl_FragColor = vec4(c+uHaze*f, f);
    }`, { tD: { value: null }, uInvP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uP: { value: Array.from({ length: AIR }, () => new THREE.Vector3()) }, uC: { value: Array.from({ length: AIR }, () => new THREE.Vector3()) }, uHaze: { value: new THREE.Vector3() }, uFar: { value: 0.02 } });
  /** Lamps that light the air: world position, and colour already scaled by brightness. */
  air: { p: THREE.Vector3; c: THREE.Vector3 }[] = []; haze = new THREE.Vector3(0.004, 0.006, 0.01); hazeDensity = 0.02; private airT = rt();
  /** Reflections: follows the mirrored ray through the picture until it meets something. Alpha of the main picture says how mirror-like each spot is. */
  private mRef = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tD, tC; uniform mat4 uInvP, uP; uniform vec2 uRes; uniform float uTime;
    vec3 vp(vec2 uv){ vec4 p = uInvP*vec4(vec3(uv, texture2D(tD, uv).r)*2.0-1.0, 1.0); return p.xyz/p.w; }
    void main(){
      gl_FragColor = vec4(0.0); float g = 1.0-texture2D(tC, vUv).a, d = texture2D(tD, vUv).r; if (g < 0.012 || d > 0.99999) return;
      vec2 px = 1.0/uRes; vec3 p = vp(vUv), r = vp(vUv+vec2(px.x,0.))-p, l = p-vp(vUv-vec2(px.x,0.)), u = vp(vUv+vec2(0.,px.y))-p, b = p-vp(vUv-vec2(0.,px.y));
      vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b)), v = normalize(p); if (dot(n,v) > 0.0) n = -n;
      vec3 R = reflect(v, n); float ign = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715)))), z0 = -p.z;
      vec3 o = p+n*(0.006+z0*0.004); float t = 0.02+z0*0.01, st = t, last = 0.0;
      for (int i=0;i<34;i++) {
        float tt = t+st*(ign-0.5); vec3 q = o+R*tt; if (q.z > -0.04) return; vec4 c = uP*vec4(q,1.0); vec2 uv = c.xy/c.w*0.5+0.5; if (uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return;
        float dz = -q.z+vp(uv).z; // how far behind the visible surface the ray is
        if (dz > 0.0 && dz < 0.06+st*1.6) {
          float a = last, e = tt; for (int k=0;k<5;k++) { float m = (a+e)*0.5; q = o+R*m; c = uP*vec4(q,1.0); uv = c.xy/c.w*0.5+0.5; if (-q.z+vp(uv).z > 0.0) e = m; else a = m; }
          vec2 ed = smoothstep(vec2(0.0),vec2(0.1),uv)*smoothstep(vec2(0.0),vec2(0.1),1.0-uv); float fade = ed.x*ed.y*(1.0-smoothstep(24.0,34.0,float(i)))*smoothstep(-0.98,-0.6,-dot(R,-v)+0.0);
          gl_FragColor = vec4(min(texture2D(tC, uv).rgb, 14.0)*fade*g, clamp(e/(e+z0),0.02,1.0)); return;
        }
        last = tt; t += st; st *= 1.17;
      }
    }`, { tD: { value: null }, tC: { value: null }, uInvP: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 } });
  /** Spreads reflections: close ones stay sharp, far ones smear, mostly up and down as they do on damp stone. */
  private mSpread = pass(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tA, tC; uniform vec2 uRes;
    void main(){ float g = 1.0-texture2D(tC, vUv).a; if (g < 0.012) { gl_FragColor = vec4(0.0); return; } vec4 c0 = texture2D(tA, vUv); vec3 s = c0.rgb; float w = 1.0, a0 = 6.283*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715)))), h = max(c0.a,0.15);
      for (int i=0;i<14;i++) { float f = (float(i)+0.5)/14.0, a = a0+float(i)*2.4; vec2 q = vUv+vec2(cos(a)*uRes.y/uRes.x,sin(a)*2.2)*sqrt(f)*0.011*h; float gg = 1.0-texture2D(tC, q).a; float k = step(0.012,gg)*(1.0-f*0.5); s += texture2D(tA, q).rgb*min(g/max(gg,1e-3),1.5)*k; w += k; }
      gl_FragColor = vec4(s/w, 1.0); }`, { tA: { value: null }, tC: { value: null }, uRes: { value: new THREE.Vector2() } });
  reflections = true; private refA = rt(); private refB = rt();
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
    varying vec2 vUv; uniform sampler2D tC, tBloom, tAO, tMask, tAir, tRef; uniform float uLine; uniform float uExp, uBloom, uTime, uPurk, uFade, uVig, uDaz; uniform vec2 uRes;
    ${TONEMAP}
    void main(){
      vec3 c = texture2D(tC, vUv).rgb; float ao = texture2D(tAO, vUv).r;
      // bright things keep their light; bounced light in corners picks up a little of the surface colour
      vec3 alb = clamp(c/(max(max(c.r,c.g),c.b)+1e-4),0.0,1.0)*0.55; c *= mix(max(vec3(ao), ao*(1.0+alb*(1.0-ao))), vec3(1.0), smoothstep(1.5,5.0,max(c.r,c.g)));
      c += texture2D(tRef, vUv).rgb;
      vec4 air = texture2D(tAir, vUv); c = c*(1.0-air.a)+air.rgb;
      vec3 soft = texture2D(tBloom, vUv).rgb / 5.0; c = mix(c, soft, uBloom) * uExp * (1.0-0.55*uDaz);
      // rods take over in the dark: colour drains and shifts blue
      float l = dot(c, vec3(0.16,0.6,0.32)); float dark = uPurk*(1.0-smoothstep(0.02,0.35,l));
      c = mix(c, l*vec3(0.78,0.95,1.3), dark*0.74);
      vec2 q = (vUv-0.5)*vec2(uRes.x/uRes.y,1.0); c *= mix(1.0, 1.0-smoothstep(0.35,1.15,length(q))*0.5, uVig);
      // the burnt-in ghost of a bright lamp
      c = mix(c, c*0.55+vec3(0.006,0.020,0.013), uDaz*0.8*exp(-dot(q,q)*5.5));
      c = toSRGB(agx(c));
      float g = hash12(gl_FragCoord.xy + fract(uTime)*vec2(311.7,173.3)) - 0.5;
      c += g*mix(0.035, 0.012, smoothstep(0.0,0.4,l*2.0));
      if (uLine > 0.01) { vec2 mk = texture2D(tMask, vUv).rg; float m0 = mk.r, e = 0.0; vec2 o = 1.7*max(1.0,uRes.y/1080.0)/uRes; for (int i=0;i<12;i++){ float a = float(i)*0.5236; e = max(e, texture2D(tMask, vUv+vec2(cos(a),sin(a))*o).r); } c = mix(c, vec3(1.0,0.93,0.78), clamp(e-m0,0.0,1.0)*(1.0-mk.g)*uLine*0.9); }
      gl_FragColor = vec4(c*(1.0-uFade), 1.0);
    }`, { tC: { value: null }, tBloom: { value: null }, tAO: { value: null }, tMask: { value: null }, tAir: { value: null }, tRef: { value: null }, uLine: { value: 0 }, uExp: { value: 1 }, uBloom: { value: 0.1 }, uTime: { value: 0 }, uPurk: { value: 0 }, uFade: { value: 0 }, uVig: { value: 1 }, uDaz: { value: 0 }, uRes: { value: new THREE.Vector2() } });

  /** Object to draw a thin outline around, if any. */
  outline: THREE.Object3D[] = [];
  /** Your arms and what you carry. They cover the outline, because they are nearer. */
  front: THREE.Object3D[] = []; private frontMat = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide, depthTest: false }); private mask = new THREE.WebGLRenderTarget(4, 4, { samples: 4 }); private maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }); private glow = 0;
  private seeU = { tSee: { value: null as THREE.Texture | null }, uSee: { value: new THREE.Vector4() } };
  private drawMask(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    // only the part you can really see gets a line: compare with how far away the finished picture is
    if (!this.maskMat.userData.see) { this.maskMat.userData.see = true; this.maskMat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, this.seeU); sh.fragmentShader = 'uniform sampler2D tSee; uniform vec4 uSee; float eyeZ(float z){ return uSee.x*uSee.y/(uSee.y-z*(uSee.y-uSee.x)); }\n' + sh.fragmentShader.replace('void main() {', 'void main() { { float a = eyeZ(gl_FragCoord.z), b = eyeZ(texture2D(tSee, gl_FragCoord.xy/uSee.zw).r); if (a > b*1.006+0.006) discard; }'); }; }
    this.seeU.tSee.value = this.main.depthTexture; this.seeU.uSee.value.set(cam.near, cam.far, this.mask.width, this.mask.height);
    const layers = cam.layers.mask, bg = scene.background; for (const o of this.outline) o.traverse((c) => c.layers.enable(OUTLINE_LAYER));
    cam.layers.set(OUTLINE_LAYER); scene.overrideMaterial = this.maskMat; scene.background = null; const auto = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.mask); this.r.setClearColor(0, 1); this.r.clear(); if (this.outline.length) this.r.render(scene, cam);
    for (const o of this.front) o.traverse((c) => c.layers.enable(FRONT_LAYER)); cam.layers.set(FRONT_LAYER); scene.overrideMaterial = this.frontMat; if (this.outline.length) this.r.render(scene, cam); for (const o of this.front) o.traverse((c) => c.layers.disable(FRONT_LAYER));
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
    this.aoA.setSize(hw, hh); this.aoB.setSize(hw, hh); this.airT.setSize(hw, hh); this.refA.setSize(hw, hh); this.refB.setSize(hw, hh);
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
      this.mBlur.uniforms.tA.value = this.aoA.texture; this.mBlur.uniforms.uPx.value.set(1 / this.aoA.width, 0); this.fs.draw(this.mBlur, this.aoB);
      this.mBlur.uniforms.tA.value = this.aoB.texture; this.mBlur.uniforms.uPx.value.set(0, 1 / this.aoA.height); this.fs.draw(this.mBlur, this.aoA); ao = this.aoA.texture;
    }
    { const u = this.mAir.uniforms, P = u.uP.value as THREE.Vector3[], C = u.uC.value as THREE.Vector3[]; u.tD.value = this.main.depthTexture; u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCam.value.copy(cam.matrixWorld); u.uEye.value.setFromMatrixPosition(cam.matrixWorld); u.uHaze.value.copy(this.haze); u.uFar.value = this.hazeDensity;
      for (let i = 0; i < AIR; i++) { const a = this.air[i]; if (a) { P[i].copy(a.p); C[i].copy(a.c); } else C[i].set(0, 0, 0); } this.fs.draw(this.mAir, this.airT); }
    if (this.outline.length) this.drawMask(scene, cam); this.glow += ((this.outline.length ? 1 : 0) - this.glow) * (this.outline.length ? 0.35 : 1);
    if (this.reflections) { const u = this.mRef.uniforms; u.tD.value = this.main.depthTexture; u.tC.value = this.main.texture; u.uInvP.value.copy(cam.projectionMatrixInverse); u.uP.value.copy(cam.projectionMatrix); u.uRes.value.set(this.refA.width, this.refA.height); this.fs.draw(this.mRef, this.refA);
      const v = this.mSpread.uniforms; v.tA.value = this.refA.texture; v.tC.value = this.main.texture; v.uRes.value.set(this.refA.width, this.refA.height); this.fs.draw(this.mSpread, this.refB); }
    const u = this.mFinal.uniforms; u.tRef.value = this.reflections ? this.refB.texture : this.black; u.tMask.value = this.mask.texture; u.uLine.value = this.glow;
    u.tBloom.value = this.bloom(this.main.texture);
    u.tC.value = this.main.texture; u.tAir.value = this.airT.texture; u.tAO.value = ao ?? this.white();
    u.uExp.value = this.exposure; u.uTime.value = time; u.uPurk.value = this.purkinje; u.uFade.value = this.fadeOut; u.uDaz.value = this.dazzle; u.uVig.value = this.vignette; u.uRes.value.set(this.w, this.h);
    this.fs.draw(this.mFinal, null);
  }
  private _white?: THREE.DataTexture;
  private white() { if (!this._white) { this._white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this._white.needsUpdate = true; } return this._white; }
}
