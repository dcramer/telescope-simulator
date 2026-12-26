import { SITE } from './ephem';
import { LIFT } from './orbits';
import * as THREE from 'three';
import { NOISE } from './glsl';
import { SMUDGES, type Smudge } from './catalog';
import atlas from '../data/atlas.json';

interface MapInfo { half: number; sb?: number; resolved?: number[] }
import { skyBasis } from './bodies';
import { vec } from './ephem';
import { DEG } from '../core/noise';

/** Nebulae and galaxies, shaped the way they look to an eye at the eyepiece rather than to a camera. */
export class DeepSky {
  group = new THREE.Group();
  gain = { value: 0.1 };
  /** 0..1: how strongly a nebula filter is suppressing everything that is not line emission */
  uhc = { value: 0 };
  colour = { value: 0 };
  /** 0..1: how much faint structure shows. Grows with aperture and with time spent looking. */
  depth = { value: 0.5 };
  private made = new Map<string, { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; d: THREE.Vector3 }>();
  private limit = 6;
  private camera?: THREE.Camera;
  private forward = new THREE.Vector3();
  private centre = new THREE.Vector3();

  prepare(camera: THREE.Camera, limit: number) {
    this.camera = camera;
    this.limit = limit;
    this.forward.set(0, 0, -1).transformDirection(camera.matrixWorld);
  }

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    const maps: Smudge[] = [];
    for (const [id, t] of Object.entries(atlas)) {
      if (t.kind === 'open') continue;
      const line = t.kind === 'planetary' || (t.kind === 'nebula' && id !== 'M78');
      maps.push({ id, ra: t.ra, dec: t.dec, kind: 8, half: t.size, pa: 0, p: [0,0,0,0], sb: 40,
        line: line ? 1 : 0, tint: line ? [0.78, 1, 0.92] : [0.97, 0.98, 1] });
    }
    for (const s of [...SMUDGES, ...maps]) {
      const mat = new THREE.ShaderMaterial({
        defines: { KIND: s.kind }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uP: { value: new THREE.Vector4(...s.p) }, uPA: { value: s.pa * DEG }, uGain: this.gain, uAmp: { value: 10 ** (0.4 * (21.9 - s.sb)) }, uTint: { value: new THREE.Color(...(s.tint ?? [0.92, 0.96, 1])) }, uHalf: { value: s.half }, uUhc: this.uhc, uLine: { value: s.line ?? 0 }, uCol: this.colour, uDepth: this.depth, tMap: { value: null } },
        vertexShader: `varying vec2 vP; varying float vAlt; ${LIFT(SITE.height)} void main(){ vP=position.xy; vec3 w=lift(normalize((modelMatrix*vec4(position,1.0)).xyz-cameraPosition)); vAlt=w.y; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*w*1000.0,1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying float vAlt; uniform vec4 uP; uniform float uPA,uGain,uAmp,uHalf,uUhc,uLine,uCol,uDepth; uniform vec3 uTint; uniform sampler2D tMap;
          ${NOISE}
          void main(){
            float a0 = dot(vP, vec2(sin(uPA),cos(uPA))), b0 = dot(vP, vec2(-cos(uPA),sin(uPA)));
            // x is west, so the major axis at position angle PA (north through east) is (-sin, cos)
            a0 = dot(vP, vec2(-sin(uPA),cos(uPA))); b0 = dot(vP, vec2(cos(uPA),sin(uPA)));
            float r0 = length(vP), I = 0.0;
            #if KIND == 8
              // a real photograph with its stars taken out, shown as an eye would see it: north up, west to the right
              vec3 px = texture2D(tMap, vP*0.5+0.5).rgb; I = pow(max(px.r,max(px.g,px.b)), 2.4)*(1.0-smoothstep(0.9,1.0,r0));
            #elif KIND == 0
              float r = length(vec2(a0,b0/uP.x)), th = atan(b0/uP.x,a0);
              float disk = exp(-r*4.2)*0.42, core = 1.0/(1.0+pow(r/uP.y,2.0)*1.6) * exp(-r*2.5);
              float arms = 0.5+0.5*cos(2.0*th - 7.5*log(max(r,0.02)) + 0.6); arms = mix(1.0, 0.35+1.3*arms*(0.7+0.6*fbm3(vec3(vP*9.0,2.0))), uP.z*smoothstep(0.08,0.25,r));
              I = core*0.85 + disk*arms;
              if (uHalf > 90.0) { // Andromeda, from measured brightness: a sharp, almost star-like centre inside a glow that fades for a long way
                float x = length(vec2(a0,b0/mix(0.8,uP.x,smoothstep(0.02,0.22,r0))))/uP.y; I = exp(3.7-6.0*pow(max(x,0.004),0.25)) + 0.075*exp(-r*3.4)*arms; }
              float lane = smoothstep(0.0,1.0, exp(-pow((b0/uP.x-0.42*(1.0-0.3*r)-0.0)/0.13,2.0))*smoothstep(0.85,0.2,abs(a0)));
              if (uP.w > 0.9) { lane = exp(-pow((b0+0.045)/0.03,2.0))*smoothstep(0.95,0.5,abs(a0)); I = core*0.8+exp(-abs(b0)*24.0-abs(a0)*2.6)*0.7+disk*0.4; }
              I *= 1.0 - uP.w*0.75*lane;
            #elif KIND == 1
              float r = length(vec2(a0*uP.x,b0))/0.62; float n = fbm3(vec3(vP*4.0,1.0));
              I = exp(-pow((r-0.72)/0.2,2.0))*(0.8+0.4*n) + 0.3*(1.0-smoothstep(0.5,0.75,r));
              I *= 1.0-0.28*smoothstep(0.3,0.9,abs(a0)/0.62/uP.x*0.7);
            #elif KIND == 2
              float n = fbm3(vec3(vP*5.0,3.0)); float w = 0.2+0.42*a0*a0*1.6; float body = (1.0-smoothstep(w,w+0.16,abs(b0)))*(1.0-smoothstep(0.42,0.68,abs(a0)));
              float foot = 1.0-smoothstep(0.35,0.62,r0/ (0.95));
              I = body*(0.55+0.5*n)*(0.75+0.6*smoothstep(0.1,0.5,abs(a0))) + foot*0.22*n;
              I += 0.13*(1.0-smoothstep(0.5,0.85,length(vec2(a0/0.75,b0))));
            #elif KIND == 3
              float r = r0/uP.x; I = 0.85/pow(1.0+r*r,1.05)*(1.0-smoothstep(0.5,1.0,r0));
            #elif KIND == 4
              vec2 q = vP; vec2 wq = q + 0.07*(vec2(fbm3(vec3(q*4.0,1.0)),fbm3(vec3(q*4.0,9.0)))-0.5)*smoothstep(0.02,0.2,length(q));
              float n = fbm3(vec3(wq*8.0,4.0)), f = fbm3(vec3(wq*24.0,7.0));
              float r = length(wq);
              // Huygens region: a bright, sharp-cornered patch spreading south-west of the Trapezium
              vec2 h = wq-vec2(0.03,-0.03); float ha = atan(h.x,-h.y);
              float fan = exp(-r*r/0.006)*0.9 + exp(-dot(h,h)/0.012)*(0.7+0.3*cos(ha-0.6));
              // wings: a west arm that curls right round and a straighter, brighter-edged east arm
              vec2 c1 = wq-vec2(0.06,-0.30); float R = length(c1*vec2(0.95,0.88)), ang = atan(c1.x,c1.y);
              float side = step(0.0,ang), fall = mix(exp(-pow(ang/1.05,2.0)), exp(-pow(ang/1.75,2.0)), side);
              float edge = mix(0.30,0.34,side) + 0.05*(n-0.5);
              float rim = (R<edge ? exp(-pow((R-edge)/0.13,2.0)) : exp(-pow((R-edge)/0.05,2.0)))*fall;
              float haze = exp(-dot(c1/vec2(0.42,0.44),c1/vec2(0.42,0.44)))*0.16;
              // the dark Fish's Mouth pushes in from the north-east
              vec2 fm = wq-vec2(-0.05,0.05); float fa = dot(fm,vec2(-0.55,0.835)), fb = dot(fm,vec2(0.835,0.55));
              float mouth = smoothstep(-0.05,0.03,fa)*exp(-pow(fb/(0.04+0.5*max(fa,0.0)),2.0));
              I = fan*1.5*(0.7+0.6*f) + rim*0.42*(0.25+0.9*n+0.35*f) + haze*(0.4+1.2*n);
              I *= 1.0-0.85*mouth*smoothstep(0.015,0.06,r);
              // M43, the detached comma to the north
              vec2 m = wq-vec2(-0.035,0.235); I += 0.34*exp(-dot(m,m)/0.0032)*(0.6+0.8*n)*(1.0-0.6*smoothstep(0.0,0.04,-m.x-0.012));
              I *= 1.0-smoothstep(0.75,1.0,r0);
            #elif KIND == 5
              vec2 q = vec2(a0,b0); float n = fbm3(vec3(q*3.2,uP.x)), f = fbm3(vec3(q*9.0,uP.x+3.0));
              float env = exp(-dot(q/vec2(0.55,uP.y*0.8),q/vec2(0.55,uP.y*0.8)));
              I = env*smoothstep(0.3,0.75,n*0.7+f*0.3)*1.3;
              if (uP.z > 0.5) { I *= 1.0-0.85*exp(-pow((a0-0.05+0.25*(n-0.5)+b0*0.35)/0.05,2.0)); I += 0.9*exp(-dot(q-vec2(0.17,0.02),q-vec2(0.17,0.02))/0.004); }
              else { float bar = exp(-pow(b0/0.09,2.0))*(1.0-smoothstep(0.35,0.55,abs(a0))); vec2 h=q-vec2(0.33,0.16); float hook = exp(-pow((length(h)-0.15)/0.05,2.0))*smoothstep(-0.05,0.1,h.x+h.y*0.2);
                I = I*0.35 + (bar*0.85+hook*0.5)*(0.6+0.7*f); }
              I *= 1.0-smoothstep(0.7,1.0,r0);
            #elif KIND == 6
              float r = length(vec2(a0,b0/0.68)); float n = fbm3(vec3(vP*5.0,5.0)); I = (1.0-smoothstep(0.3,0.75,r+0.35*(n-0.5)))*(0.6+0.6*n);
            #else
              I = (1.0-smoothstep(0.42,0.6,r0))*(1.0-0.25*(1.0-smoothstep(0.0,0.3,r0)));
            #endif
            float X = 1.0/(max(vAlt,0.0)+0.06);
            I *= uAmp*uGain*mix(0.75,1.3,uDepth)*exp(-0.14*max(0.0,X-1.0))*step(0.0,vAlt)*mix(1.0, mix(0.22,1.15,uLine), uUhc);
            vec3 c = mix(vec3(0.93,0.98,1.0), uTint, clamp(uCol*I*5.0,0.1,1.0)); // eyes see colour only where the light is strong
            #if KIND == 8
              vec3 hue = px/max(max(px.r,px.g),max(px.b,1e-3)); c = mix(vec3(0.92,0.98,1.0), mix(uTint, hue, mix(0.55,0.16,uLine)), clamp(uCol*smoothstep(0.004,0.12,I)*1.1,0.0,0.85));
            #endif
            gl_FragColor = vec4(c*max(I,0.0),1.0);
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat), d = vec(s.ra, s.dec), h = Math.tan(s.half / 60 * DEG);
      mesh.matrixAutoUpdate = false; mesh.renderOrder = 3;
      mesh.matrix.copy(skyBasis(d)).scale(new THREE.Vector3(h, h, h)).setPosition(d);
      this.group.add(mesh); this.made.set(s.id, { mesh, mat, d });
    }
  }
  /** Three only visits these meshes when the camera frustum reaches them. */
  async loadMaps(base: string) {
    const read = async (name: string): Promise<Record<string, MapInfo>> => {
      try { return await (await fetch(base + 'deep/' + name + '.json')).json(); }
      catch { return {}; }
    };
    const list = Object.assign({}, ...await Promise.all([read('index'), read('atlas')]));
    const loader = new THREE.TextureLoader();
    for (const [id, o] of this.made) {
      const m: MapInfo = list[id];
      if (!m) continue;
      const amp = m.sb === undefined ? o.mat.uniforms.uAmp.value : 10 ** (0.4 * (21.9 - m.sb));
      let requested = false;
      o.mesh.onBeforeRender = (_r, _scene, camera) => {
        if (m.resolved) {
          const at = THREE.MathUtils.clamp(this.limit - 8, 0, m.resolved.length - 1);
          const resolved = THREE.MathUtils.lerp(m.resolved[Math.floor(at)], m.resolved[Math.ceil(at)], at % 1);
          o.mat.uniforms.uAmp.value = amp * (1 - resolved);
        }
        // Reflection probes also visit every mesh. Only the active viewing
        // camera may request a map, and only near the gaze for a wide view.
        if (requested || camera !== this.camera || !(camera instanceof THREE.PerspectiveCamera)) return;
        if (camera.fov >= 10) {
          this.centre.copy(o.d).transformDirection(this.group.matrixWorld);
          if (m.half < 9 || this.centre.y < 0 || this.forward.dot(this.centre) < Math.cos(12 * DEG)) return;
        }
        requested = true;
        loader.load(base + 'deep/' + id + '.webp', texture => {
          texture.colorSpace = THREE.NoColorSpace;
          texture.anisotropy = 4;
          o.mat.uniforms.tMap.value = texture;
          o.mat.uniforms.uAmp.value = amp;
          o.mat.defines.KIND = 8;
          o.mat.needsUpdate = true;
          const h = Math.tan(m.half / 60 * DEG);
          o.mesh.matrix.copy(skyBasis(o.d)).scale(new THREE.Vector3(h, h, h)).setPosition(o.d);
          for (const twin of { M31: ['M32', 'M110'], M51: ['M51b'] }[id] ?? []) {
            const w = this.made.get(twin);
            if (w) w.mesh.visible = false;
          }
        });
      };
    }
  }
}
