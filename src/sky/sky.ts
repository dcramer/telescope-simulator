import * as THREE from 'three';
import { DEG, rng, hash2 } from '../core/noise';
import { eyeGain, nightLight, type NightLight } from './light';
import { Bodies } from './bodies';
import { CLUSTERS, MULTIPLES } from './catalog';
import { DeepSky } from './deepsky';
import { Ephemeris, vec } from './ephem';

export const STAR_LAYER = 1, CHART_LAYER = 2;
const R = 1000;
const BV: [number, number[]][] = [[-0.4, [0.58, 0.7, 1]], [0, [0.75, 0.84, 1]], [0.4, [0.96, 0.96, 1]], [0.65, [1, 0.95, 0.86]], [1, [1, 0.84, 0.64]], [1.5, [1, 0.7, 0.42]], [2.2, [1, 0.52, 0.26]], [3, [1, 0.4, 0.18]]];
function bvColor(ci: number, out: Float32Array | number[], o: number) {
  let i = 1; while (i < BV.length - 1 && BV[i][0] < ci) i++;
  const [a, ca] = BV[i - 1], [b, cb] = BV[i], t = THREE.MathUtils.clamp((ci - a) / (b - a), 0, 1);
  for (let k = 0; k < 3; k++) out[o + k] = ca[k] + (cb[k] - ca[k]) * t;
}

export interface SkyView {
  /** mirrors out of line, across the picture */
  mirrorX?: number; mirrorY?: number;
  pxPerRad: number; limit: number; starGain: number; gamma: number; psf: number; halo: number;
  defocus: number; obstruction: number; spikes: number; jitter: number; twinkle: number;
  bahtinov: number; focusShift: number; sky: number; milky: number; deep: number; planet: number; moon: number; uhc: number; colour: number; dark: number; depth?: number;
}
export const NAKED: SkyView = { pxPerRad: 900, limit: 6, starGain: 0.16, gamma: 0.5, psf: 0.72, halo: 1.6, defocus: 0, obstruction: 0, spikes: 0, jitter: 0, twinkle: 1, bahtinov: 0, focusShift: 0, sky: 1, milky: 0.42, deep: 0.05, planet: 2, moon: 12, uhc: 0, colour: 0.5, dark: 1 };

export interface NamedStar { name: string; ra: number; dec: number; mag: number; dir: THREE.Vector3 }
export interface Figure { id: string; name: string; dir: THREE.Vector3 }

export class Sky {
  group = new THREE.Group();
  eph = new Ephemeris();
  bodies!: Bodies; deep = new DeepSky();
  names: NamedStar[] = []; figures: Figure[] = [];
  chart!: THREE.LineSegments;
  private starMat: THREE.ShaderMaterial; private dome: THREE.Mesh; private domeMat: THREE.ShaderMaterial;
  private faint!: THREE.Points; private planetPts!: THREE.Points;
  private faintAt = new THREE.Vector3(); private faintKey = '';

  constructor() {
    this.starMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uPpr: { value: 900 }, uLimit: { value: 6 }, uGain: { value: 0.1 }, uGamma: { value: 0.5 }, uPsf: { value: 0.8 }, uHalo: { value: 1 }, uDefocus: { value: 0 }, uObs: { value: 0 }, uCol: { value: new THREE.Vector2() }, uSpikes: { value: 0 },
        uJitter: { value: 0 }, uBaht: { value: 0 }, uShift: { value: 0 }, uTwinkle: { value: 1 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uMoon: { value: new THREE.Vector4(0, 0, 1, 2) }, uMoonWash: { value: 0 }, uDpr: { value: 1 },
        tDepth: { value: null }, uUseDepth: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aMag; attribute vec3 aCol; // aMag: magnitude, resolved radius in radians
        uniform float uPpr,uLimit,uGain,uGamma,uPsf,uHalo,uDefocus,uJitter,uTwinkle,uTime,uMoonWash,uSpikes,uBaht; uniform vec2 uRes; uniform vec4 uMoon;
        varying vec3 vC; varying float vI,vS,vH,vSpk; 
        float h(float n){ return fract(sin(n)*43758.5453); }
        void main(){
          vec3 wd = normalize(mat3(modelMatrix)*position); float s = max(wd.y,0.0), X = 1.0/(s+0.05*exp(-11.0*s)+0.0);
          float md = dot(position,uMoon.xyz);
          float mag = aMag.x + 0.17*(min(X,20.0)-1.0) + uMoonWash*2.2*exp(-acos(clamp(md,-1.0,1.0))*4.0);
          float b = pow(10.0, 0.4*(uLimit-mag));
          if (b < 0.5 || wd.y < -0.01 || md > uMoon.w || aMag.y*uPpr > 14.0) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
          float id = dot(position, vec3(917.0,331.0,127.0));
          float tw = 1.0 + uTwinkle*(0.10+0.45*pow(1.0-s,3.0))*(sin(uTime*(7.0+5.0*h(id))+id)*0.6+sin(uTime*(13.0+9.0*h(id+3.0))+id*2.0)*0.4);
          vI = uGain*min(pow(b,uGamma),60.0)*smoothstep(0.5,2.2,b)*tw; float R = aMag.y*uPpr; vI *= mix(1.0,0.14,smoothstep(1.0,4.0,R))*(1.0-smoothstep(6.0,14.0,R)); // a resolved disc keeps only its glow
          float lb0 = log(max(b,1.0)), lb = min(lb0, 5.2);
          vS = uPsf*(1.0+(0.10*lb+0.05*pow(clamp(lb0-2.6,0.0,6.0),1.45))*step(uDefocus,2.0)); vH = uHalo*lb;
          vec3 sat = pow(aCol, vec3(1.7)); vC = mix(vec3(dot(sat,vec3(0.33)))*1.3, sat, clamp(0.22+lb*0.19,0.0,1.0)); vC = mix(vC, vC*vec3(1.12,0.93,0.8), clamp((X-1.5)*0.12,0.0,1.0));
          vSpk = uSpikes*clamp(lb-3.2,0.0,6.0); if (uBaht > 0.5) vSpk = clamp(lb-1.5,0.0,8.0)*2.2;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
          vec2 j = vec2(sin(uTime*5.1+id*0.02)+0.6*sin(uTime*11.7+1.0), cos(uTime*4.3+id*0.03)+0.6*sin(uTime*9.1));
          gl_Position.xy += j*uJitter/uRes*2.0*gl_Position.w;
          gl_PointSize = min(2.0*(max(vS*3.0,uDefocus+2.0)+vH*2.6+vSpk*7.0)+1.0, 900.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec2 uCol; uniform float uDefocus,uObs,uUseDepth,uDpr,uBaht,uShift; uniform sampler2D tDepth; uniform vec2 uRes; varying vec3 vC; varying float vI,vS,vH,vSpk;
        void main(){
          if (uUseDepth > 0.5 && texture2D(tDepth, gl_FragCoord.xy/uRes).r < 0.99999) discard;
          vec2 q = (gl_PointCoord-0.5); float size = 2.0*(max(vS*3.0,uDefocus+2.0)+vH*2.6+vSpk*7.0)+1.0; q *= size; float r = length(q);
          float I = exp(-r*r/(2.0*vS*vS));
          I += 0.03*exp(-pow((r-vS*3.3)/(0.5*vS+0.4),2.0))*step(2.0,vS);
          float k = 0.0;
          if (uDefocus > 0.6) {
            float area = 2.0*vS*vS/(2.0*vS*vS+uDefocus*uDefocus); float R = uDefocus+vS*0.7, w = 0.7+vS*0.5;
            float d = (1.0-smoothstep(R-w,R+w,r))*smoothstep(uObs*R-w,uObs*R+w, length(q-uCol*R*(1.0-uObs)*0.9)+(uObs<0.05?99.0:0.0));
            d *= 0.75+0.35*cos((r/R)*18.0)*smoothstep(4.0,14.0,R)+0.5*smoothstep(R*0.72,R,r);
            k = smoothstep(0.6,2.0,uDefocus/vS); I = mix(I, d*pow(area,0.72)*1.6, k);
          }
          { float cl = length(uCol); if (cl > 0.02) { vec2 cd = uCol/cl; float t = dot(q,cd), n = q.x*cd.y-q.y*cd.x, wd = vS+0.55*max(t,0.0); I += (1.0-k)*0.6*smoothstep(-vS,vS,t)*exp(-max(t,0.0)/(vS*(0.6+5.0*cl)))*exp(-n*n/(2.0*wd*wd)); } } // mirrors out of line: stars grow a tail
          I += (1.0-k)*0.05*exp(-r/(vH*0.55+0.01))*step(0.01,vH)*(1.0-smoothstep(0.35,0.98,r/(size*0.5)));
          if (uBaht > 0.5) {
            // three gratings, three spikes: the middle one slides sideways with focus error
            float L = vSpk*3.4+0.5, w = 0.9+vS*0.35; I = I*0.35;
            for (int i=-1;i<=1;i++) { float a = float(i)*0.36; vec2 d = vec2(cos(a),sin(a)), n = vec2(-d.y,d.x); float off = i==0 ? uShift : 0.0;
              float e = dot(q,n)-off, t = abs(dot(q,d)); I += 0.55*exp(-e*e/(2.0*w*w))*exp(-t/L)*(0.72+0.28*cos(t*0.9)); }
          } else if (vSpk > 0.0) { vec2 a = abs(q); I += (1.0-k)*0.16*(exp(-a.x*a.x*0.9-a.y/(vSpk*2.2+0.1))+exp(-a.y*a.y*0.9-a.x/(vSpk*2.2+0.1))); }
          gl_FragColor = vec4(vC*vI*I*smoothstep(size*0.5,size*0.5-1.5,r),1.0);
        }`,
    });
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { tMW: { value: null }, uInv: { value: new THREE.Matrix3() }, uSky: { value: 1 }, uMilky: { value: 1 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uMoonI: { value: new THREE.Vector2() }, uTwi: { value: 0 }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uTown: { value: 60 }, uGain: { value: 1e-5 }, uCloud: { value: 0 }, uCloudAt: { value: 0 } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w*0.999999; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform sampler2D tMW; uniform mat3 uInv; uniform float uSky,uMilky,uTwi,uTown,uGain; uniform vec2 uMoonI; uniform vec3 uMoon,uSun;
        uniform float uCloud,uCloudAt; float ch(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); } float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ch(i),ch(i+vec2(1,0)),f.x),mix(ch(i+vec2(0,1)),ch(i+vec2(1,1)),f.x),f.y); } float cfbm(vec2 p){ float a = 0.5, s = 0.0; for (int i=0;i<5;i++) { s += a*cn(p); p = mat2(0.8,0.6,-0.6,0.8)*p*2.07+1.7; a *= 0.5; } return s*1.03; }
        float air(float h){ return 1.0/sqrt(1.0-0.96*(1.0-h*h)); }
        void main(){ // brightness in nanolamberts, by source
          vec3 d = normalize(vD); float h = max(d.y,0.0), X = air(h), az = clamp(dot(normalize(d.xz+1e-5),normalize(uSun.xz+1e-5)),-0.9999,0.9999);
          // starlight and airglow: a little brighter towards the horizon, faintly green in a band
          vec3 c = 65.0*mix(1.0,1.55,pow(1.0-h,3.0))*vec3(0.80,0.98,1.28); c += vec3(10.0,24.0,12.0)*exp(-pow((h-0.16)/0.13,2.0));
          // town glow: warm, low, and strongest over the town to the south-east
          float t = max(0.0,dot(normalize(d.xz+1e-5),normalize(vec2(0.75,0.6)))); c += uTown*vec3(1.28,0.98,0.72)*(0.55+4.2*exp(-h*7.0)*(0.7+1.6*t*t*t)+0.9*exp(-h*2.6));
          // moonlight scattered by the air
          if (uMoonI.x > 0.0) { float cm = clamp(dot(d,uMoon),-1.0,1.0), sep = degrees(acos(cm)); float f = 229087.0*(1.06+cm*cm)+pow(10.0,6.15-max(sep,2.5)/40.0)+1.6e6*exp(-sep*0.9)+1.3e5*exp(-sep*0.2); c += f*uMoonI.x*uMoonI.y*(1.0-pow(10.0,-0.0688*X))*mix(vec3(0.60,0.92,1.62),vec3(1.0,0.99,0.97),exp(-sep*0.09)); }
          // twilight: blue overhead, a yellow to red band where the Sun is, and the Earth's shadow opposite
          if (uTwi > 0.01) { float up = clamp((uSun.y*57.3+18.0)/16.0,0.0,1.1), side = az*0.5+0.5; vec3 blue = vec3(0.42,0.86,1.75)*(1.0+1.1*exp(-h*3.0)), glow = mix(vec3(3.2,1.05,0.35),vec3(2.7,1.7,0.8),up)*exp(-h*mix(11.0,5.0,up))*pow(side,mix(5.0,2.2,up))*mix(16.0,5.0,up);
            vec3 belt = vec3(1.5,0.85,1.0)*exp(-pow((h-0.16)/0.09,2.0))*pow(1.0-side,2.0)*1.4*smoothstep(0.55,0.95,up); c += uTwi*(blue+glow+belt)*mix(1.0,0.6,(1.0-side)*exp(-h*9.0)); }
          vec3 e = uInv*d; vec2 uv = vec2(fract(0.5-atan(e.y,e.x)/6.2831853), asin(clamp(e.z,-1.0,1.0))/3.14159265+0.5);
          vec3 mw = textureLod(tMW,uv,0.0).rgb; mw = max(mw-vec3(0.028),0.0); float l = dot(mw,vec3(0.33));
          mw = mix(vec3(l),mw,0.6)*(0.30+3.4*l); c *= uSky; c += mw*uMilky*vec3(0.92,0.98,1.12)*exp(-0.16*min(X-1.0,8.0));
          // thin high cloud low down: lit from below just after sunset, then only a faint shape against the glow of the town
          if (uCloud > 0.0 && h < 0.42) { vec2 q = d.xz/(h+0.09); q = vec2(q.x*0.8+q.y*0.6,q.y*0.8-q.x*0.6)*vec2(0.34,1.15)+vec2(uCloudAt,3.0); float w = cfbm(q*0.55+7.0), n = cfbm(q+w*1.7); float k = smoothstep(0.40,0.70,n)*smoothstep(0.42,0.16,h)*smoothstep(0.0,0.03,h)*uCloud;
            float up = clamp((uSun.y*57.3+10.0)/11.0,0.0,1.0), side = az*0.5+0.5; vec3 lit = mix(vec3(0.55,0.62,0.95),mix(vec3(5.6,1.5,0.75),vec3(5.2,3.0,1.7),up),pow(side,2.2))*mix(0.12,1.05,up)*exp(-h*1.6); c = mix(c, c*mix(0.42,0.22,up)+uTwi*lit+uTown*vec3(1.25,0.95,0.70)*1.5*exp(-h*3.5), k*0.85); }
          c = mix(vec3(30.0), c, smoothstep(-0.05,0.0,d.y))*uGain; c = clamp(c, 0.0, 60.0);
          gl_FragColor = vec4(c,1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), this.domeMat);
    this.dome.renderOrder = 1; this.dome.frustumCulled = false;
  }

  async load(base: string, tex: { milky: THREE.Texture; color: THREE.Texture; sx: THREE.Texture; sy: THREE.Texture }) {
    const [buf, names, cons] = await Promise.all([
      fetch(base + 'stars.bin').then((r) => r.arrayBuffer()), fetch(base + 'names.json').then((r) => r.json()), fetch(base + 'constellations.json').then((r) => r.json())]);
    const n = buf.byteLength / 16, pos = new Float32Array(buf, 0, n * 3), mc = new Int16Array(buf, n * 12, n * 2);
    const mag = new Float32Array(n * 2), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { mag[i * 2] = mc[i * 2] / 1000; bvColor(mc[i * 2 + 1] / 1000, col, i * 3); }
    for (const [ra, dec] of MULTIPLES) {
      const d = vec(ra, dec), lim = Math.cos(50 / 3600 * DEG);
      for (let i = 0; i < n; i++) if (pos[i * 3] * d.x + pos[i * 3 + 1] * d.y + pos[i * 3 + 2] * d.z > lim) mag[i * 2] = 40;
    }
    this.cat = [pos, mag]; this.group.add(this.points(pos, mag, col));
    this.group.add(this.extras());
    this.faint = this.points(new Float32Array(36000 * 3), new Float32Array(36000 * 2), new Float32Array(36000 * 3)); this.faint.geometry.setDrawRange(0, 0);
    this.planetPts = this.points(new Float32Array(36), new Float32Array(24).fill(40), new Float32Array(36).fill(1));
    this.group.add(this.faint, this.planetPts);

    this.bodies = new Bodies(tex); this.group.add(this.bodies.group, this.deep.group);
    this.domeMat.uniforms.tMW.value = tex.milky;
    this.names = (names as [string, number, number, number][]).map(([name, ra, dec, m]) => ({ name, ra, dec, mag: m, dir: vec(ra, dec) }));
    const seg: number[] = [];
    for (const c of cons) {
      this.figures.push({ id: c.id, name: c.name, dir: vec(c.at[0], c.at[1]) });
      for (const l of c.lines) for (let i = 1; i < l.length; i++) {
        const a = vec(l[i - 1][0], l[i - 1][1]), b = vec(l[i][0], l[i][1]), gap = Math.min(0.3, 0.012 / a.distanceTo(b));
        seg.push(...a.clone().lerp(b, gap).toArray(), ...b.clone().lerp(a, gap).toArray());
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    this.chart = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x5b86b8, transparent: true, opacity: 0.3, depthWrite: false }));
    this.chart.layers.set(CHART_LAYER); this.chart.frustumCulled = false; this.chart.renderOrder = 4; this.chart.visible = false;
    this.group.add(this.chart); this.group.scale.setScalar(R); this.group.matrixAutoUpdate = false;
  }
  private cat: Float32Array[] = [];
  /** Catalogue stars brighter than `mag` within `deg` of the north celestial pole, as [x, y, z, mag]. */
  bright(mag: number, deg: number) { const [P, M] = this.cat, out: number[][] = [], z = Math.cos(deg * DEG); for (let i = 0; i < M.length / 2; i++) if (M[i * 2] < mag && P[i * 3 + 2] > z) out.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], M[i * 2]]); return out; }
  addTo(scene: THREE.Scene) { scene.add(this.dome, this.group, this.streak); }

  // ---- meteors: a few an hour on an ordinary night, too quick to point at
  private streak = (() => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uI: { value: 0 }, uPx: { value: new THREE.Vector2() } },
    vertexShader: 'uniform vec3 uA,uB; uniform vec2 uPx; varying vec2 vS; void main(){ vec4 a = projectionMatrix*viewMatrix*vec4(uA+cameraPosition,1.0), b = projectionMatrix*viewMatrix*vec4(uB+cameraPosition,1.0); vS = vec2(position.x+0.5,position.y*2.0); if (a.w < 1.0 || b.w < 1.0) { gl_Position = vec4(2.0); return; } vec2 d = normalize((b.xy/b.w-a.xy/a.w)/uPx+1e-6); vec4 p = mix(a,b,vS.x); p.xy += vec2(-d.y,d.x)*vS.y*2.4*uPx*p.w; gl_Position = p; }',
    fragmentShader: 'uniform float uI; varying vec2 vS; void main(){ float w = mix(0.15,0.6,vS.x); gl_FragColor = vec4(vec3(0.82,1.0,0.95)*uI*pow(vS.x,2.2)*exp(-vS.y*vS.y/(w*w)),1.0); }' }); const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); s.frustumCulled = false; s.renderOrder = 4; s.layers.set(STAR_LAYER); s.visible = false; return s; })();
  private fall = { t: 9, len: 1, a: new THREE.Vector3(), b: new THREE.Vector3(), mag: 1 }; private last = 0; private nextFall = 40 + Math.random() * 120;
  /** Starts a meteor now. */
  meteor() { const f = this.fall, az = Math.random() * 6.283, alt = (22 + Math.random() * 45) * DEG; f.a.set(Math.cos(alt) * Math.cos(az), Math.sin(alt), Math.cos(alt) * Math.sin(az)); const side = new THREE.Vector3(Math.random() - 0.5, -0.45 * Math.random() - 0.1, Math.random() - 0.5); side.addScaledVector(f.a, -side.dot(f.a)).normalize(); f.b.copy(f.a).addScaledVector(side, Math.tan((7 + Math.random() * 14) * DEG)).normalize(); f.t = 0; f.len = 0.35 + Math.random() * 0.5; f.mag = 3.2 - 3.6 * Math.random() ** 2; }
  private fallTick(time: number) { const dt = Math.min(0.1, Math.max(0, time - this.last)), f = this.fall; this.last = time; if ((this.nextFall -= dt) < 0) { this.nextFall = -Math.log(1 - Math.random() * 0.98) * 240; if (this.light.faintest > 3.5) this.meteor(); } if (f.t > f.len + 0.25) { this.streak.visible = false; return; } f.t += dt; const q = f.t / f.len, u = this.streak.material.uniforms, at = (o: THREE.Vector3, k: number) => o.copy(f.a).lerp(f.b, THREE.MathUtils.clamp(k, 0, 1)).normalize().multiplyScalar(900); at(u.uB.value, q); at(u.uA.value, q - 0.5); u.uI.value = 0.16 * 10 ** (0.2 * (this.light.faintest - f.mag)) * 0.7 * Math.sin(Math.min(1, q) * Math.PI) ** 0.6 * (q > 1 ? 0 : 1); this.streak.visible = q < 1.4; }

  private points(pos: Float32Array, mag: Float32Array, col: Float32Array) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMag', new THREE.BufferAttribute(mag, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, this.starMat); p.frustumCulled = false; p.renderOrder = 4; p.layers.set(STAR_LAYER); return p;
  }
  /** Close doubles and cluster members the catalogue is missing. */
  private extras() {
    const P: number[] = [], M: number[] = [], C: number[] = [];
    const put = (ra: number, dec: number, east: number, north: number, m: number, ci: number) => { // offsets in radians
      const d = vec(ra, dec), n = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(), e = n.clone().cross(d);
      d.addScaledVector(e, east).addScaledVector(n, north).normalize(); P.push(d.x, d.y, d.z); M.push(m, 0); const c = [1, 1, 1]; bvColor(ci, c, 0); C.push(...c);
    };
    const as = DEG / 3600, am = DEG / 60;
    for (const [ra, dec, l] of MULTIPLES) for (const [e, n, m, ci] of l) put(ra, dec, e * as, n * as, m, ci);
    CLUSTERS.forEach((c, k) => {
      const r = rng(77 + k);
      for (let i = 0; i < c.n; i++) {
        let d: number;
        if (c.king) { const u = r(); d = c.core * Math.sqrt(1 / Math.pow(1 - u * 0.985, 1.25) - 1); if (d > c.r) d = r() * c.r; }
        else { do { d = c.core * Math.sqrt(-1.6 * Math.log(1 - r())); } while (d > c.r); }
        const a = r() * Math.PI * 2, t = Math.pow(r(), c.king ? 0.42 : 0.6), m = c.m0 + (c.m1 - c.m0) * t;
        const red = r() < (c.red ?? 0) || (c.king && t < 0.35); put(c.ra, c.dec, Math.cos(a) * d * am, Math.sin(a) * d * am, m, red ? 1.35 : c.king ? 0.6 : 0.05 + r() * 0.35);
      }
    });
    return this.points(new Float32Array(P), new Float32Array(M), new Float32Array(C));
  }
  /** Fills in stars below the catalogue limit, seeded per square degree so they never move. */
  private updateFaint(dir: THREE.Vector3, radius: number, limit: number) {
    const key = `${radius.toFixed(2)}|${limit.toFixed(1)}`;
    if (key === this.faintKey && dir.angleTo(this.faintAt) < radius * 0.25) return;
    this.faintKey = key; this.faintAt.copy(dir);
    const g = this.faint.geometry, P = g.attributes.position.array as Float32Array, M = g.attributes.aMag.array as Float32Array, C = g.attributes.aCol.array as Float32Array;
    let k = 0; const reach = radius * 1.35 + 1, cap = 36000, cosR = Math.cos(reach * DEG);
    if (limit > 9.2) {
      const dec = Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1)) / DEG, ra = (Math.atan2(dir.y, dir.x) / DEG + 360) % 360, ngp = vec(192.859, 27.128);
      for (let di = Math.floor(dec - reach); di <= dec + reach; di++) {
        if (di < -90 || di > 89) continue;
        const cd = Math.max(0.01, Math.cos((di + 0.5) * DEG)), nra = Math.max(1, Math.round(360 * cd)), span = Math.min(nra / 2, Math.ceil(reach / 360 * nra / Math.max(0.05, cd) * cd) + 1), c0 = Math.floor(ra / 360 * nra);
        for (let q = -Math.ceil(span); q <= Math.ceil(span); q++) {
          const ci = ((c0 + q) % nra + nra) % nra, centre = vec((ci + 0.5) / nra * 360, di + 0.5);
          if (centre.dot(dir) < cosR) continue;
          const b = Math.abs(Math.asin(centre.dot(ngp))) / DEG, dens = 0.4 + 2.9 * Math.exp(-b / 11), r = rng(Math.floor(hash2(ci, di, 5) * 1e9));
          const n = Math.floor(230 * dens * (0.8 + 0.4 * r()));
          for (let i = 0; i < n && k < cap; i++) {
            const a = r(), d = r(), u = r(), t = r(), m = 13.9 + Math.log10(Math.max(u, 1e-4)) / 0.42; // N(<m) grows as 10^0.42m
            if (m < 8.9 || m > limit + 0.6) continue;
            const v = vec((ci + a) / nra * 360, di + d); P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z; M[k * 2] = m; M[k * 2 + 1] = 0; bvColor(0.1 + t * 1.3, C, k * 3); k++;
          }
        }
      }
    }
    g.setDrawRange(0, k); for (const a of ['position', 'aMag', 'aCol']) g.attributes[a].needsUpdate = true;
  }

  /** Moves the sky to the current instant. */
  tick(time: number) {
    this.fallTick(time); { const u = this.domeMat.uniforms; u.uCloud.value = 0.35 + 0.65 * THREE.MathUtils.smoothstep(this.eph.sunAlt, -14, -5); u.uCloudAt.value = (this.eph.ms / 3.6e6 % 240) * 0.35; }
    this.eph.update(); this.bodies.update(this.eph); this.starMat.uniforms.uTime.value = time;
    const P = this.planetPts.geometry.attributes.position.array as Float32Array, M = this.planetPts.geometry.attributes.aMag.array as Float32Array, C = this.planetPts.geometry.attributes.aCol.array as Float32Array;
    let k = 0; const tint: Record<string, number[]> = { Mars: [1, 0.62, 0.36], Saturn: [1, 0.9, 0.7], Jupiter: [1, 0.95, 0.85], Uranus: [0.7, 1, 1], Neptune: [0.6, 0.75, 1] };
    const put = (d: THREE.Vector3, m: number, r: number, c: number[]) => { P.set([d.x, d.y, d.z], k * 3); M.set([m, r], k * 2); C.set(c, k * 3); k++; };
    for (const b of this.eph.bodies.values()) if (b.id !== 'Moon') put(b.dir, b.mag, b.radius, tint[b.id] ?? [1, 1, 0.95]);
    for (const s of this.eph.satellites) put(s.dir, s.mag, 0, [1, 0.97, 0.9]);
    this.planetPts.geometry.setDrawRange(0, k); for (const a of ['position', 'aMag', 'aCol']) this.planetPts.geometry.attributes[a].needsUpdate = true;
    const u = this.domeMat.uniforms, moon = this.eph.bodies.get('Moon')!;
    this.eph.toWorld(moon.dir, u.uMoon.value); const L = this.light = nightLight(this.eph.sunAlt, Math.asin(THREE.MathUtils.clamp(u.uMoon.value.y, -1, 1)) / DEG, moon.phase, this.lamps); u.uMoonI.value.set(L.moonI, 10 ** (-0.4 * 0.172 * L.moonX)); u.uTown.value = L.town; u.uTwi.value = L.twilight; u.uSun.value.copy(this.eph.sun); u.uGain.value = eyeGain(L.total);
    u.uInv.value.setFromMatrix4(this.eph.rot).transpose();
    this.starMat.uniforms.uMoon.value.set(moon.dir.x, moon.dir.y, moon.dir.z, Math.cos(moon.radius));
    this.starMat.uniforms.uMoonWash.value = Math.min(1, L.moonlight * 2);
  }
  light: NightLight = nightLight(-40, -10, 0); /** stray light in the yard, 0..1 */ lamps = 0;
  /** Moonlight on the ground, 0 to 1, evened out the way eyes do it: a half Moon gives a tenth of a full Moon's light but looks about a third as bright. */
  get moonlight() { return Math.min(1, this.light.moonlight ** 0.5); }
  moonDir(out = new THREE.Vector3()) { return this.eph.toWorld(this.eph.bodies.get('Moon')!.dir, out); }

  /** Sets exposure and optics for whichever camera renders next. */
  prepare(cam: THREE.Camera, v: SkyView, w: number, h: number, dir?: THREE.Vector3, fieldDeg = 0) {
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    this.dome.position.copy(p); this.dome.updateMatrixWorld();
    this.group.matrix.copy(this.eph.rot).scale(new THREE.Vector3(R, R, R)).setPosition(p); this.group.updateMatrixWorld(true);
    const s = this.starMat.uniforms;
    s.uPpr.value = v.pxPerRad; s.uCol.value.set(v.mirrorX ?? 0, v.mirrorY ?? 0); s.uLimit.value = v.limit; s.uGain.value = v.starGain; s.uGamma.value = v.gamma; s.uPsf.value = v.psf; s.uHalo.value = v.halo; s.uDefocus.value = v.defocus; s.uObs.value = v.obstruction;
    s.uSpikes.value = v.spikes; s.uJitter.value = v.jitter; s.uBaht.value = v.bahtinov; s.uShift.value = v.focusShift; s.uTwinkle.value = v.twinkle; s.uRes.value.set(w, h); this.streak.material.uniforms.uPx.value.set(1 / w, 1 / h);
    const d = this.domeMat.uniforms; d.uSky.value = v.sky; d.uMilky.value = v.milky; d.uGain.value = eyeGain(this.light.total) * v.dark;
    this.deep.gain.value = v.deep; this.deep.uhc.value = v.uhc; this.deep.colour.value = v.colour; this.deep.depth.value = v.depth ?? 0.2; this.bodies.gain.value = v.planet; this.bodies.moonGain.value = v.moon; this.bodies.show(v.pxPerRad, this.eph);
    if (dir) this.updateFaint(dir, fieldDeg, v.limit); else this.faint.geometry.setDrawRange(0, 0), this.faintKey = '';
  }
  depth(t: THREE.Texture | null) { this.starMat.uniforms.tDepth.value = t; this.starMat.uniforms.uUseDepth.value = t ? 1 : 0; }
}
