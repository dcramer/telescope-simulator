import { movePairs, catalogueMask } from './pairs';
import * as THREE from 'three';
import { DEG } from '../core/noise';
import { eyeGain, nightLight, type NightLight } from './light';
import { Bodies, type BodyMaps } from './bodies';
import { MULTIPLES } from './catalog';
import { DeepSky } from './deepsky';
import { CometSky } from './comet';
import { Ephemeris, SITE, vec } from './ephem';
import { LIFT, VARIABLES, variableMag } from './orbits';
import { Passes } from './passes';
import { Speckle } from './speckle';
import { bvColor, CAP, SPLIT, StarTiles, unpack } from './stars';

export const STAR_LAYER = 1, CHART_LAYER = 2;
const R = 1000;
export interface SkyView {
  /** mirrors out of line, across the picture */
  mirrorX?: number; mirrorY?: number;
  pxPerRad: number; limit: number; starGain: number; gamma: number; psf: number; halo: number;
  defocus: number; obstruction: number; spikes: number; jitter: number; twinkle: number;
  bahtinov: number; /** pixels for each speck of the star pattern, or 0 to draw plain points */ speck?: number; cap?: number; /** how the air spreads colours, in pixels */ prism?: [number, number]; /** finest detail that shows, in radians */ res?: number; focusShift: number; sky: number; milky: number; deep: number; planet: number; moon: number; uhc: number; colour: number; dark: number; depth?: number;
}
export const NAKED: SkyView = { pxPerRad: 900, limit: 6, starGain: 0.16, gamma: 0.5, psf: 0.72, halo: 1.6, defocus: 0, obstruction: 0, spikes: 0, jitter: 0, twinkle: 1, bahtinov: 0, focusShift: 0, sky: 1, milky: 1, deep: 1, planet: 2, moon: 12, uhc: 0, colour: 0.5, dark: 1 };

export interface NamedStar { name: string; ra: number; dec: number; mag: number; dir: THREE.Vector3 }
export interface Figure { id: string; name: string; dir: THREE.Vector3 }

export class Sky {
  group = new THREE.Group();
  eph = new Ephemeris();
  bodies!: Bodies; deep = new DeepSky(); speckle = new Speckle(); comet = new CometSky(); passes = new Passes();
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
        tDepth: { value: null }, uUseDepth: { value: 0 }, tSpeck: { value: this.speckle.tex }, uSpeck: { value: 0 }, uCap: { value: 60 }, uPrism: { value: new THREE.Vector2() },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aMag; attribute vec3 aCol; // aMag: magnitude, resolved radius in radians
        uniform float uPpr,uLimit,uGain,uGamma,uPsf,uHalo,uDefocus,uJitter,uTwinkle,uTime,uMoonWash,uSpikes,uBaht,uSpeck,uCap; uniform vec2 uRes; uniform vec4 uMoon;
        varying vec3 vC; varying float vI,vS,vH,vSpk,vBig; flat varying float vFr;
        float h(float n){ return fract(sin(n)*43758.5453); }
        ${LIFT(SITE.height)}
        void main(){
          vec3 wd = lift(normalize(mat3(modelMatrix)*position)); float s = max(wd.y,0.0), X = 1.0/(s+0.05*exp(-11.0*s)+0.0);
          float md = dot(position,uMoon.xyz);
          float mag = aMag.x + 0.17*(min(X,20.0)-1.0) + uMoonWash*2.2*exp(-acos(clamp(md,-1.0,1.0))*4.0);
          float b = pow(10.0, 0.4*(uLimit-mag));
          if (b < 0.5 || wd.y < -0.01 || md > uMoon.w || aMag.y*uPpr > 14.0) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
          float id = dot(position, vec3(917.0,331.0,127.0));
          float tw = 1.0 + uTwinkle*(0.10+0.45*pow(1.0-s,3.0))*(sin(uTime*(7.0+5.0*h(id))+id)*0.6+sin(uTime*(13.0+9.0*h(id+3.0))+id*2.0)*0.4);
          vI = uGain*min(pow(b,uGamma),uCap)*smoothstep(0.5,2.2,b)*tw; if (uSpeck <= 0.0) vI = 4.5*(1.0-exp(-vI/4.5)); float R = aMag.y*uPpr; vI *= mix(1.0,0.14,smoothstep(1.0,4.0,R))*(1.0-smoothstep(6.0,14.0,R)); // a resolved disc keeps only its glow
          float lb0 = log(max(b,1.0)), lb = min(lb0, 5.2); vFr = h(id+7.0)*64.0+uTime*17.0; vBig = uSpeck > 0.0 ? uSpeck*64.0*clamp(0.16+0.105*log2(1.0+vI*4.0),0.16,1.0)+length(vec2(2.0)) : 0.0;
          vS = uPsf*(1.0+(0.05*lb+0.016*pow(clamp(lb0-2.6,0.0,6.0),1.45))*step(uDefocus,2.0)); // brighter mostly means brighter, hardly wider vH = uHalo*lb;
          vec3 sat = pow(aCol, vec3(1.7)); vC = mix(vec3(dot(sat,vec3(0.33)))*1.3, sat, clamp(0.22+lb*0.19,0.0,1.0)); vC = mix(vC, vC*vec3(1.12,0.93,0.8), clamp((X-1.5)*0.12,0.0,1.0));
          vSpk = uSpeck > 0.0 ? 0.0 : uSpikes*clamp(lb-3.2,0.0,6.0); if (uBaht > 0.5) vSpk = clamp(lb-1.5,0.0,8.0)*2.2*max(1.0,uRes.y/1050.0);
          gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*wd*1000.0,1.0);
          vec2 j = vec2(sin(uTime*5.1+id*0.02)+0.6*sin(uTime*11.7+1.0), cos(uTime*4.3+id*0.03)+0.6*sin(uTime*9.1));
          gl_Position.xy += j*uJitter/uRes*2.0*gl_Position.w;
          gl_PointSize = min(2.0*max(max(vS*3.0,uDefocus+2.0)+vH*2.6+vSpk*7.0,vBig)+1.0, 1000.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec2 uCol,uPrism; uniform float uDefocus,uObs,uUseDepth,uDpr,uBaht,uShift,uSpeck; uniform sampler2D tDepth,tSpeck; uniform vec2 uRes; varying vec3 vC; varying float vI,vS,vH,vSpk,vBig; flat varying float vFr;
        float cell(vec2 t, float f){ f = mod(floor(f),64.0); return texture2D(tSpeck,(vec2(mod(f,8.0),floor(f/8.0))+clamp(t,0.004,0.996))*0.125).r; }
        float speck(vec2 q, float wide){ vec2 t = q/(uSpeck*128.0*wide)+0.5; vec2 e = abs(t-0.5); if (max(e.x,e.y) > 0.5) return 0.0; float f = fract(vFr); return mix(cell(t,vFr),cell(t,vFr+1.0),f); }
        void main(){
          if (uUseDepth > 0.5 && texture2D(tDepth, gl_FragCoord.xy/uRes).r < 0.99999) discard;
          vec2 q = (gl_PointCoord-0.5); float size = min(2.0*max(max(vS*3.0,uDefocus+2.0)+vH*2.6+vSpk*7.0,vBig)+1.0, 1000.0); q *= size; float r = length(q);
          float I = exp(-r*r/(2.0*vS*vS));
          float k = 0.0; vec3 J = vec3(0.0); if (uSpeck > 0.0) { J = vec3(speck(q+uPrism*0.5,1.12),speck(q,1.0),speck(q-uPrism*0.5,0.86)); I = 0.0; }
          if (uDefocus > 0.6) {
            float area = 2.0*vS*vS/(2.0*vS*vS+uDefocus*uDefocus); float R = uDefocus+vS*0.7, w = 0.7+vS*0.5;
            float d = (1.0-smoothstep(R-w,R+w,r))*smoothstep(uObs*R-w,uObs*R+w, length(q-uCol*R*(1.0-uObs)*0.9)+(uObs<0.05?99.0:0.0));
            d *= 0.75+0.35*cos((r/R)*18.0)*smoothstep(4.0,14.0,R)+0.5*smoothstep(R*0.72,R,r);
            k = smoothstep(0.6,2.0,uDefocus/vS); I = mix(I, d*pow(area,0.72)*1.6, k);
          }
          { float cl = length(uCol); if (cl > 0.02) { vec2 cd = uCol/cl; float t = dot(q,cd), n = q.x*cd.y-q.y*cd.x, wd = vS+0.55*max(t,0.0); I += (1.0-k)*0.6*smoothstep(-vS,vS,t)*exp(-max(t,0.0)/(vS*(0.6+5.0*cl)))*exp(-n*n/(2.0*wd*wd)); } } // mirrors out of line: stars grow a tail
          I += (1.0-k)*0.012*exp(-r/(vH*0.45+0.01))*step(0.01,vH)*(1.0-smoothstep(0.35,0.98,r/(size*0.5)));
          if (uBaht > 0.5) {
            // three gratings, three spikes: the middle one slides sideways with focus error
            float L = vSpk*3.4+0.5, w = 0.9+vS*0.35; I = I*0.35;
            for (int i=-1;i<=1;i++) { float a = float(i)*0.36; vec2 d = vec2(cos(a),sin(a)), n = vec2(-d.y,d.x); float off = i==0 ? uShift : 0.0;
              float e = dot(q,n)-off, t = abs(dot(q,d)); I += 0.55*exp(-e*e/(2.0*w*w))*exp(-t/L)*(0.72+0.28*cos(t*0.9)); }
          } else if (vSpk > 0.0) { vec2 a = abs(q); I += (1.0-k)*0.16*(exp(-a.x*a.x*0.9-a.y/(vSpk*2.2+0.1))+exp(-a.y*a.y*0.9-a.x/(vSpk*2.2+0.1))); }
          J = 0.17*log2(1.0+vI*J*4.0)*(1.0-k); // your eye evens out a bright star enough to show the specks inside it
          gl_FragColor = vec4((vC*vI*I+mix(vC,vec3(1.0),0.55*smoothstep(0.7,1.5,J.g))*J)*smoothstep(size*0.5,size*0.5-1.5,r),1.0);
        }`,
    });
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { tMW: { value: null }, uInv: { value: new THREE.Matrix3() }, uSky: { value: 1 }, uMilky: { value: 1 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uMoonI: { value: new THREE.Vector2() }, uTwi: { value: 0 }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunJ: { value: new THREE.Vector3(1, 0, 0) }, uTown: { value: 60 }, uGain: { value: 1e-5 }, uCloud: { value: 0 }, uCloudAt: { value: 0 } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w*0.999999; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vD; uniform sampler2D tMW; uniform mat3 uInv; uniform float uSky,uMilky,uTwi,uTown,uGain; uniform vec2 uMoonI; uniform vec3 uMoon,uSun,uSunJ;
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
          vec3 e = uInv*d;
          // sunlight on dust between the planets: a soft cone along the zodiac after dusk and before dawn, and a very faint patch opposite the Sun
          { float cs = clamp(dot(e,uSunJ),-1.0,1.0), el = max(degrees(acos(cs)),14.0), b = abs(dot(e,vec3(0.0,-0.397777,0.917482))), k = mix(3.4,1.5,smoothstep(35.0,90.0,el));
            float z = 0.263*(2310.0*pow(30.0/el,2.65)*exp(-b*k)+45.0*exp(-pow((180.0-el)/14.0,2.0))+38.0*exp(-b*5.0)); c += min(z,900.0)*vec3(1.08,1.0,0.88)*exp(-0.16*min(X-1.0,10.0)); }
          vec2 uv = vec2(fract(0.5-atan(e.y,e.x)/6.2831853), asin(clamp(e.z,-1.0,1.0))/3.14159265+0.5);
          vec3 mw = textureLod(tMW,uv,0.0).rgb; mw *= mw*266.8; float l = dot(mw,vec3(0.3,0.5,0.2));
          mw = mix(vec3(l)*vec3(0.94,0.99,1.1),mw,0.34); c *= uSky; c += mw*uMilky*exp(-0.16*min(X-1.0,8.0)); // NASA's measured map, in nanolamberts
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

  async load(base: string, tex: { milky: THREE.Texture } & BodyMaps) {
    const [buf, names, cons] = await Promise.all([
      fetch(base + 'stars.bin').then((r) => r.arrayBuffer()), fetch(base + 'names.json').then((r) => r.json()), fetch(base + 'constellations.json').then((r) => r.json()), this.tiles.load(base)]);
    const { pos, mag, col } = unpack(new Uint32Array(buf)), n = mag.length / 2;
    const star = new THREE.Vector3();
    for (let i = 0; i < n; i++) if (this.replaced(star.fromArray(pos, i * 3))) mag[i * 2] = 40;
    const bright = this.points(pos, mag, col); this.cat = [pos, mag]; this.group.add(bright);
    this.changing = VARIABLES.map((v) => { const d = vec(v.ra, v.dec); let at = 0, best = -1; for (let i = 0; i < n; i++) { const c = pos[i * 3] * d.x + pos[i * 3 + 1] * d.y + pos[i * 3 + 2] * d.z; if (c > best + 1e-9 && mag[i * 2] < 10.5) { best = c; at = i; } } return at; }); this.starMags = bright.geometry.attributes.aMag as THREE.BufferAttribute;
    const extra = this.extras(); movePairs(extra, MULTIPLES, () => this.eph.ms); this.group.add(extra);
    this.faint = this.points(new Float32Array(CAP * 3), new Float32Array(CAP * 2), new Float32Array(CAP * 3)); this.faint.geometry.setDrawRange(0, 0);
    this.planetPts = this.points(new Float32Array(360), new Float32Array(240).fill(40), new Float32Array(360).fill(1));
    this.group.add(this.faint, this.planetPts);

    this.bodies = new Bodies(tex); this.group.add(this.bodies.group, this.deep.group, this.comet.group);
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
  private changing: number[] = []; private starMags!: THREE.BufferAttribute; private changedAt = 0;
  /** Sets the stars that change to how bright they are now. */
  private change() { if (Math.abs(this.eph.ms - this.changedAt) < 120e3) return; this.changedAt = this.eph.ms; VARIABLES.forEach((v, i) => { this.cat[1][this.changing[i] * 2] = variableMag(v, this.eph.ms); }); this.starMags.needsUpdate = true; }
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
    const as = DEG / 3600;
    for (const [ra, dec, l] of MULTIPLES) for (const [e, n, m, ci] of l) put(ra, dec, e * as, n * as, m, ci);
    return this.points(new Float32Array(P), new Float32Array(M), new Float32Array(C));
  }
  private replaced = catalogueMask(MULTIPLES);
  private tiles = new StarTiles(this.replaced);
  /** Stars too faint for the naked eye, near where you point: real ones from the sky tiles, and below their limit made-up ones, as thick as the real ones there. */
  private updateFaint(dir: THREE.Vector3, radius: number, limit: number) {
    const reach = radius * 1.35 + 0.6, fresh = this.tiles.want(dir, reach, limit), key = `${radius.toFixed(2)}|${limit.toFixed(1)}`;
    if (!fresh && key === this.faintKey && dir.angleTo(this.faintAt) < radius * 0.25 * DEG + 0.1 * DEG) return;
    this.faintKey = key; this.faintAt.copy(dir); const g = this.faint.geometry, P = g.attributes.position.array as Float32Array, M = g.attributes.aMag.array as Float32Array, C = g.attributes.aCol.array as Float32Array;
    g.setDrawRange(0, limit > SPLIT ? this.tiles.gather(dir, reach, limit + 0.6, P, M, C) : 0); for (const a of ['position', 'aMag', 'aCol']) g.attributes[a].needsUpdate = true;
  }

  /** Moves the sky to the current instant. */
  tick(time: number) {
    this.fallTick(time); { const u = this.domeMat.uniforms; u.uCloud.value = 0.35 + 0.65 * THREE.MathUtils.smoothstep(this.eph.sunAlt, -14, -5); u.uCloudAt.value = (this.eph.ms / 3.6e6 % 240) * 0.35; }
    this.eph.update(); this.bodies.update(this.eph); this.comet.update(this.eph); this.change(); this.starMat.uniforms.uTime.value = time;
    const P = this.planetPts.geometry.attributes.position.array as Float32Array, M = this.planetPts.geometry.attributes.aMag.array as Float32Array, C = this.planetPts.geometry.attributes.aCol.array as Float32Array;
    let k = 0; const tint: Record<string, number[]> = { Mars: [1, 0.62, 0.36], Saturn: [1, 0.9, 0.7], Jupiter: [1, 0.95, 0.85], Uranus: [0.7, 1, 1], Neptune: [0.6, 0.75, 1] };
    const put = (d: THREE.Vector3, m: number, r: number, c: number[]) => { P.set([d.x, d.y, d.z], k * 3); M.set([m, r], k * 2); C.set(c, k * 3); k++; };
    for (const b of this.eph.bodies.values()) if (b.id !== 'Moon') put(b.dir, b.mag, b.radius, tint[b.id] ?? [1, 1, 0.95]);
    for (const s of this.eph.satellites) put(s.dir, s.mag, 0, [1, 0.97, 0.9]); if (this.comet.head) put(this.comet.head.dir, this.comet.head.mag, 0, [1, 0.95, 0.8]);
    { const back = new THREE.Matrix4().copy(this.eph.rot).transpose(); for (const s of this.passes.tick(time, this.eph.sun, this.eph.sunAlt)) if (k < 118) put(s.dir.applyMatrix4(back), s.mag, 0, s.color); }
    this.planetPts.geometry.setDrawRange(0, k); for (const a of ['position', 'aMag', 'aCol']) this.planetPts.geometry.attributes[a].needsUpdate = true;
    const u = this.domeMat.uniforms, moon = this.eph.bodies.get('Moon')!;
    this.eph.toWorld(moon.dir, u.uMoon.value); const L = this.light = nightLight(this.eph.sunAlt, Math.asin(THREE.MathUtils.clamp(u.uMoon.value.y, -1, 1)) / DEG, moon.phase, this.lamps, this.eph.eclipse.light); u.uMoonI.value.set(L.moonI, 10 ** (-0.4 * 0.172 * L.moonX)); u.uTown.value = L.town; u.uTwi.value = L.twilight; u.uSun.value.copy(this.eph.sun); u.uSunJ.value.copy(this.eph.sunJ); u.uGain.value = eyeGain(L.total);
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
    this.deep.gain.value = v.deep * d.uGain.value * 65; this.comet.gain.value = d.uGain.value * v.sky; s.uSpeck.value = v.speck ?? 0; s.uCap.value = v.cap ?? 60; s.uPrism.value.set(...(v.prism ?? [0, 0])); this.deep.uhc.value = v.uhc; this.deep.colour.value = v.colour; this.deep.depth.value = v.depth ?? 0.2; this.bodies.gain.value = v.planet; this.bodies.moonGain.value = v.moon; this.bodies.show(v.pxPerRad, this.eph, v.res ?? 4e-4);
    this.deep.prepare(cam, v.limit);
    if (dir) this.updateFaint(dir, fieldDeg, v.limit); else this.faint.geometry.setDrawRange(0, 0), this.faintKey = '';
  }
  depth(t: THREE.Texture | null) { this.starMat.uniforms.tDepth.value = t; this.starMat.uniforms.uUseDepth.value = t ? 1 : 0; }
}
