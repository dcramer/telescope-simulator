import * as THREE from 'three';
import { NOISE } from './glsl';
import { BODIES, SITE, type BodyId, type Ephemeris } from './ephem';
import { days, LIFT, redSpot } from './orbits';

const KIND: Record<BodyId, number> = { Moon: 0, Jupiter: 1, Saturn: 2, Mars: 3, Venus: 4, Mercury: 5, Uranus: 6, Neptune: 7 };
const OBLATE: Partial<Record<BodyId, number>> = { Jupiter: 0.0649, Saturn: 0.098 };

/** Quad basis for a point on the sky: x is west, y is celestial north, z faces the observer. */
export function skyBasis(d: THREE.Vector3, m = new THREE.Matrix4()) {
  const n = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize();
  const w = d.clone().cross(n);
  return m.makeBasis(w, n, d.clone().negate());
}

export interface BodyMaps { color: THREE.Texture; sx: THREE.Texture; sy: THREE.Texture; shade: THREE.Texture; jupiter: THREE.Texture; mars: THREE.Texture; saturn: THREE.Texture; ring: THREE.Texture }
/** Discs ray-traced per pixel, so phase, tilt, ring shadows and rotation are all correct for the date. */
export class Bodies {
  group = new THREE.Group();
  private mats = new Map<BodyId, { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }>();
  gain = { value: 1 };
  moonGain = { value: 1 };

  constructor(tex: BodyMaps) {
    const geo = new THREE.PlaneGeometry(2, 2);
    for (const id of BODIES) {
      const ext = id === 'Saturn' ? 2.5 : 1.06;
      const mat = new THREE.ShaderMaterial({
        defines: { KIND: KIND[id] }, transparent: true, depthWrite: false, blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uExt: { value: ext }, uPole: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() },
          uObl: { value: 1 / (1 - (OBLATE[id] ?? 0)) }, uGain: id === 'Moon' ? this.moonGain : this.gain,
          tC: { value: id === 'Jupiter' ? tex.jupiter : id === 'Mars' ? tex.mars : id === 'Saturn' ? tex.saturn : tex.color }, tShade: { value: tex.shade }, tRing: { value: tex.ring }, uFine: { value: 0 }, tSx: { value: tex.sx }, tSy: { value: tex.sy }, uSpot: { value: 0 }, uMoons: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1e3, 0)) }, uEAt: { value: new THREE.Vector3(0, 0, 1e3) }, uEAl: { value: new THREE.Vector3(1, 0, 0) }, uEW: { value: new THREE.Vector2() },
        },
        vertexShader: /* glsl */ `varying vec2 vP; varying float vAlt; uniform float uExt; ${LIFT(SITE.height)}
          void main(){ vP = position.xy*uExt; vec3 w = lift(normalize(mat3(modelMatrix)*position+modelMatrix[3].xyz-cameraPosition)); vAlt = w.y; gl_Position = projectionMatrix*vec4(mat3(viewMatrix)*w*1000.0,1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying float vAlt; uniform vec3 uPole,uX,uY,uSun; uniform float uObl,uGain,uFine,uSpot; uniform vec4 uMoons[4]; uniform vec3 uEAt,uEAl; uniform vec2 uEW; uniform sampler2D tC,tSx,tSy,tShade,tRing;
          ${NOISE}
          const float PI = 3.14159265;
          vec3 sq(vec3 p){ return p + (uObl-1.0)*dot(p,uPole)*uPole; }
          float hit(vec3 o, vec3 v, float s){ vec3 a=sq(o), b=sq(v); float bb=dot(b,b), ab=dot(a,b), D=ab*ab-bb*(dot(a,a)-1.0); return D<0.0 ? -1e3 : (-ab+s*sqrt(D))/bb; }
          // the finest detail that gets through the air and the telescope picks the sharpness of the map. w is its width in dots for a full turn
          float lod(float w, float aa){ return log2(max(1.0, max(uFine*0.7, aa)*w/6.2831853)); }
          vec4 ringAt(float r){ float w = max(uFine*0.6,0.002); return textureLod(tRing, vec2(clamp((r-1.236)/1.091,0.001,0.999),0.5), log2(max(1.0,w*1877.0)))*smoothstep(1.236-w,1.236+w,r)*(1.0-smoothstep(2.327-w,2.327+w,r)); }
          float dsl(float s){ float t=(s*255.0-127.5)/127.5; return sign(t)*t*t*0.8; }
          float ringTau(float r){ return ringAt(r).a; }
          void main(){
            vec2 q = vP; float aa = max(max(fwidth(q.x), uFine*0.55), 1e-4);
            vec3 o = vec3(q,0.0), V=vec3(0,0,1);
            // distance to limb, softened over a pixel
            float z = hit(o,V,1.0); float lim = length(sq(vec3(q,0.0)) - V*dot(sq(vec3(q,0.0)),V));
            float edge = z > -1e2 ? 1.0 : 0.0;
            #if KIND == 0 || KIND >= 3
              edge = 1.0 - smoothstep(1.0-aa*1.2, 1.0+aa*0.4, length(q)); if (length(q) > 0.9995) q *= 0.9995/length(q);
              z = sqrt(max(0.0,1.0-dot(q,q)));
            #endif
            vec3 p = vec3(q,z), s = sq(p), N = normalize(sq(s));
            float lat = asin(clamp(dot(s,uPole),-1.0,1.0)), lon = atan(dot(s,uY),dot(s,uX));
            vec3 c = vec3(0.0); float mu0 = dot(N,uSun), mu = max(N.z,0.02), lit;
            #if KIND == 0
              vec2 uv = vec2((lon/PI*180.0+100.0)/200.0, lat/PI+0.5);
              vec3 E = normalize(cross(uPole,s)), No = cross(s,E);
              float ls0 = lod(5760.0,aa), gx = dsl(textureLod(tSx,uv,ls0).r), gy = dsl(textureLod(tSy,uv,ls0).r);
              vec3 n2 = normalize(s - 1.2*(gx*E+gy*No));
              float m0 = dot(n2,uSun), full = smoothstep(0.75,1.0,uSun.z);
              // the Moon is a retro-reflector: no limb darkening at full
              float ls = 2.0*max(m0,0.0)/(max(m0,0.0)+max(mu,0.05));
              float lam = max(m0,0.0)*1.15;
              lit = mix(lam, ls, 0.45+0.4*full) * 1.0;
              // real shadows: the Sun must stand higher than the hills to the east or west of here. It is half a degree wide, so their edges are soft
              float es = dot(uSun,E) > 0.0 ? 0.0 : 0.5, hz = texture2D(tShade, vec2(clamp(uv.x,0.0002,0.9998)*0.5+es, uv.y)).r; hz *= hz*0.5585; lit *= mix(smoothstep(-0.0052,0.0052,asin(clamp(mu0,-1.0,1.0))-hz), 1.0, smoothstep(0.985,0.9995,uSun.z)); // near full Moon every shadow hides behind what casts it
              vec3 alb = textureLod(tC,uv,lod(8192.0,aa)).rgb; alb = pow(alb, vec3(1.18));
              c = alb*(lit + 0.0035*(1.0-uSun.z)*vec3(0.8,0.95,1.2))*1.25;
              if (uEW.y > 0.0) { // the Earth's shadow: dark at the edge, copper inside, from sunlight bent through our own air
                vec3 e = p-uEAt; float off = length(e-dot(e,uEAl)*uEAl), pen = smoothstep(uEW.y,uEW.x,off), umb = smoothstep(uEW.x+0.025,uEW.x-0.03,off), deep = off/max(uEW.x,1e-3);
                vec3 glow = mix(vec3(0.011,0.0026,0.0009), vec3(0.030,0.016,0.011), smoothstep(0.45,1.0,deep)); c *= mix(vec3(1.0-0.93*pen*pen), glow*(1.0+smoothstep(0.85,1.0,deep)*vec3(0.4,1.2,2.2)), umb); }
            #elif KIND == 1
              c = textureLod(tC, vec2((lon-uSpot)/(2.0*PI)+0.3643, lat/PI+0.5), lod(3072.0,aa)).rgb; c = mix(vec3(dot(c,vec3(0.3,0.55,0.15))), c, 0.85)*1.25; // spacecraft map, with the Great Red Spot at its longitude
              c *= pow(max(mu0,0.0),0.72)*0.95;
              for (int i=0;i<4;i++) { vec3 m = uMoons[i].xyz-p; float t = dot(m,uSun); if (t > 0.0) { float off = length(m-t*uSun), w = t*0.00094+uFine*0.5+0.0015; c *= 1.0-0.985*(1.0-smoothstep(uMoons[i].w-w,uMoons[i].w+w,off)); } } // the shadows of its moons
              edge *= smoothstep(0.0,0.16+uFine*1.5,N.z);
            #elif KIND == 2
              c = textureLod(tC, vec2(lon/(2.0*PI)+0.5, lat/PI+0.5), lod(1024.0,aa)).rgb*1.12;
              c *= pow(max(mu0,0.0),0.7)*0.8;
              if (edge > 0.5) { float t = -dot(p,uPole)/dot(uSun,uPole); if (t>0.0) c *= 1.0-0.85*ringTau(length(p+uSun*t)); }
              edge *= smoothstep(0.0,0.14+uFine*1.5,N.z);
              float zr = -dot(vec3(q,0.0),uPole)/(abs(uPole.z)<1e-4?1e-4:uPole.z); vec3 rp = vec3(q,zr); float tau = ringTau(length(rp));
              if (tau > 0.0 && (edge < 0.01 || zr > z)) {
                float sh = hit(rp,uSun,1.0) > 0.0 ? 0.04 : 1.0;
                vec3 rc = ringAt(length(rp)).rgb*(0.55+0.6*tau)*sh;
                c = mix(c*edge, rc, tau); edge = max(edge, tau);
              } else c *= edge;
              c /= max(edge,1e-3);
            #elif KIND == 3
              c = textureLod(tC, vec2(lon/(2.0*PI)+0.5, lat/PI+0.5), lod(2048.0,aa)).rgb; c = mix(vec3(dot(c,vec3(0.4,0.5,0.1))), c, 0.62)*vec3(1.75,1.7,1.45);
              c *= pow(max(mu0,0.0),0.6)*0.95;
            #elif KIND == 4
              c = vec3(1.0,0.97,0.88)*pow(max(mu0,0.0),0.6)*1.6;
            #elif KIND == 5
              c = vec3(0.75,0.7,0.65)*max(mu0,0.0);
            #elif KIND == 6
              c = vec3(0.6,0.88,0.86)*pow(max(mu0,0.0),0.6)*0.45;
            #else
              c = vec3(0.42,0.6,0.95)*pow(max(mu0,0.0),0.6)*0.28;
            #endif
            float X = 1.0/(max(vAlt,0.0)+0.06); vec3 ext = exp(-vec3(0.05,0.09,0.16)*max(0.0,X-1.0));
            float a = clamp(edge,0.0,1.0) * step(-0.02,vAlt);
            gl_FragColor = vec4(c*ext*uGain*a, 0.0); // the sky's glow is in front of everything beyond it
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; mesh.frustumCulled = false;
      this.group.add(mesh); this.mats.set(id, { mesh, mat });
    }
  }
  update(e: Ephemeris) {
    const B = new THREE.Matrix4(), I = new THREE.Matrix4();
    for (const [id, { mesh, mat }] of this.mats) {
      const s = e.bodies.get(id)!; const r = s.radius * mat.uniforms.uExt.value;
      skyBasis(s.dir, B); I.copy(B).transpose();
      mesh.matrix.copy(B).scale(new THREE.Vector3(r, r, r)).setPosition(s.dir);
      const y = s.pole.clone().cross(s.prime);
      mat.uniforms.uPole.value.copy(s.pole).applyMatrix4(I); mat.uniforms.uX.value.copy(s.prime).applyMatrix4(I);
      mat.uniforms.uY.value.copy(y).applyMatrix4(I); mat.uniforms.uSun.value.copy(s.sun).applyMatrix4(I);
      if (id === 'Jupiter') { mat.uniforms.uSpot.value = redSpot(days(e.ms)) * Math.PI / 180; e.shadows.forEach((m, i) => { const w = mat.uniforms.uMoons.value[i] as THREE.Vector4, v = new THREE.Vector3(m.x, m.y, m.z).applyMatrix4(I); w.set(v.x, v.y, v.z, m.w); }); }
      if (id === 'Moon') { mat.uniforms.uEAt.value.copy(e.eclipse.at).applyMatrix4(I); mat.uniforms.uEAl.value.copy(e.eclipse.along).applyMatrix4(I); mat.uniforms.uEW.value.set(e.eclipse.umbra, e.eclipse.light < 0.9999 ? e.eclipse.penumbra : 0); }
    }
  }
  /** Hide discs too small to resolve; the star renderer draws those as points. */
  show(pxPerRad: number, e: Ephemeris, res: number) { for (const [id, { mesh, mat }] of this.mats) { mat.uniforms.uFine.value = res / e.bodies.get(id)!.radius; mesh.visible = e.bodies.get(id)!.radius * pxPerRad > 1.1; } }
}
