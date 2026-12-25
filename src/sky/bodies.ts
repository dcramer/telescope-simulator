import * as THREE from 'three';
import { NOISE } from './glsl';
import { BODIES, type BodyId, type Ephemeris } from './ephem';

const KIND: Record<BodyId, number> = { Moon: 0, Jupiter: 1, Saturn: 2, Mars: 3, Venus: 4, Mercury: 5, Uranus: 6, Neptune: 7 };
const OBLATE: Partial<Record<BodyId, number>> = { Jupiter: 0.0649, Saturn: 0.098 };

/** Quad basis for a point on the sky: x is west, y is celestial north, z faces the observer. */
export function skyBasis(d: THREE.Vector3, m = new THREE.Matrix4()) {
  const n = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize();
  const w = d.clone().cross(n);
  return m.makeBasis(w, n, d.clone().negate());
}

/** Discs ray-traced per pixel, so phase, tilt, ring shadows and rotation are all correct for the date. */
export class Bodies {
  group = new THREE.Group();
  private mats = new Map<BodyId, { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }>();
  gain = { value: 1 };
  moonGain = { value: 1 };

  constructor(tex: { color: THREE.Texture; sx: THREE.Texture; sy: THREE.Texture }) {
    const geo = new THREE.PlaneGeometry(2, 2);
    for (const id of BODIES) {
      const ext = id === 'Saturn' ? 2.5 : 1.06;
      const mat = new THREE.ShaderMaterial({
        defines: { KIND: KIND[id] }, transparent: true, depthWrite: false, blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uExt: { value: ext }, uPole: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() },
          uObl: { value: 1 / (1 - (OBLATE[id] ?? 0)) }, uGain: id === 'Moon' ? this.moonGain : this.gain,
          tC: { value: tex.color }, tSx: { value: tex.sx }, tSy: { value: tex.sy }, uExt2: { value: 1 },
        },
        vertexShader: /* glsl */ `varying vec2 vP; varying float vAlt; uniform float uExt;
          void main(){ vP = position.xy*uExt; vec4 w = modelMatrix*vec4(position,1.0); vAlt = normalize(w.xyz-cameraPosition).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying float vAlt; uniform vec3 uPole,uX,uY,uSun; uniform float uObl,uGain; uniform sampler2D tC,tSx,tSy;
          ${NOISE}
          const float PI = 3.14159265;
          vec3 sq(vec3 p){ return p + (uObl-1.0)*dot(p,uPole)*uPole; }
          float hit(vec3 o, vec3 v, float s){ vec3 a=sq(o), b=sq(v); float bb=dot(b,b), ab=dot(a,b), D=ab*ab-bb*(dot(a,a)-1.0); return D<0.0 ? -1e3 : (-ab+s*sqrt(D))/bb; }
          float dsl(float s){ float t=(s*255.0-127.5)/127.5; return sign(t)*t*t*0.8; }
          float ringTau(float r){
            float n = vn(vec3(r*60.0,1.0,2.0))*0.6+vn(vec3(r*210.0,4.0,2.0))*0.4;
            float c = smoothstep(1.235,1.27,r)*(1.0-smoothstep(1.52,1.53,r))*(0.10+0.12*(r-1.23)/0.3);
            float b = smoothstep(1.52,1.535,r)*(1.0-smoothstep(1.945,1.953,r))*(0.78+0.22*n);
            float a = smoothstep(2.022,2.03,r)*(1.0-smoothstep(2.262,2.27,r))*(0.55+0.12*n)*(1.0-0.75*smoothstep(0.006,0.0,abs(r-2.214)));
            return c+b+a+0.03*step(1.95,r)*step(r,2.03);
          }
          void main(){
            vec2 q = vP; float aa = max(fwidth(q.x), 1e-4);
            vec3 o = vec3(q,0.0), V=vec3(0,0,1);
            // distance to limb, softened over a pixel
            float z = hit(o,V,1.0); float lim = length(sq(vec3(q,0.0)) - V*dot(sq(vec3(q,0.0)),V));
            float edge = z > -1e2 ? 1.0 : 0.0;
            #if KIND == 0 || KIND >= 3
              edge = 1.0 - smoothstep(1.0-aa*1.4, 1.0+aa*0.2, length(q)); if (length(q) > 0.9995) q *= 0.9995/length(q);
              z = sqrt(max(0.0,1.0-dot(q,q)));
            #endif
            vec3 p = vec3(q,z), s = sq(p), N = normalize(sq(s));
            float lat = asin(clamp(dot(s,uPole),-1.0,1.0)), lon = atan(dot(s,uY),dot(s,uX));
            vec3 c = vec3(0.0); float mu0 = dot(N,uSun), mu = max(N.z,0.02), lit;
            #if KIND == 0
              vec2 uv = vec2((lon/PI*180.0+100.0)/200.0, lat/PI+0.5);
              vec3 E = normalize(cross(uPole,s)), No = cross(s,E);
              float gx = dsl(texture2D(tSx,uv).r), gy = dsl(texture2D(tSy,uv).r);
              vec3 n2 = normalize(s - 1.35*(gx*E+gy*No));
              float m0 = dot(n2,uSun), full = smoothstep(0.75,1.0,uSun.z);
              // the Moon is a retro-reflector: no limb darkening at full
              float ls = 2.0*max(m0,0.0)/(max(m0,0.0)+max(mu,0.05));
              float lam = max(m0,0.0)*1.15;
              lit = mix(lam, ls, 0.45+0.4*full) * smoothstep(-0.045,0.05,mu0);
              vec3 alb = texture2D(tC,uv).rgb; alb = pow(alb, vec3(1.18));
              c = alb*(lit + 0.0035*(1.0-uSun.z)*vec3(0.8,0.95,1.2))*1.25;
            #elif KIND == 1
              float la = lat/PI*180.0, turb = fbm3(vec3(cos(lon)*4.0,sin(lon)*4.0,la*0.35));
              float y = la + (turb-0.5)*5.0;
              vec3 zone = vec3(0.98,0.93,0.82), belt = vec3(0.62,0.42,0.28);
              float b = 0.0;
              b += 0.95*smoothstep(6.0,8.0,y)*(1.0-smoothstep(17.0,20.0,y));
              b += 0.85*smoothstep(-21.0,-18.0,y)*(1.0-smoothstep(-8.0,-6.0,y))*(0.8+0.4*turb);
              b += 0.45*smoothstep(25.0,27.0,y)*(1.0-smoothstep(30.0,33.0,y));
              b += 0.4*smoothstep(-34.0,-31.0,y)*(1.0-smoothstep(-28.0,-26.0,y));
              b += 0.1*fbm3(vec3(cos(lon)*2.0,sin(lon)*2.0,la*1.4));
              c = mix(zone,belt,clamp(b,0.0,1.0)*0.85);
              c = mix(c, vec3(0.66,0.6,0.55), smoothstep(38.0,62.0,abs(la))*0.8);
              vec2 g = vec2(mod(lon-1.1+PI,2.0*PI)-PI, (la+22.0)/57.3)*vec2(0.93,1.0);
              float gr = length(g/vec2(0.15,0.1)); c = mix(c, vec3(0.95,0.88,0.76), (1.0-smoothstep(1.1,1.7,gr))*0.8); c = mix(c, vec3(0.78,0.36,0.22), 1.0-smoothstep(0.6,1.05,gr));
              c *= pow(max(mu0,0.0),0.72)*0.95;
              edge *= smoothstep(0.0,0.16,N.z);
            #elif KIND == 2
              float la = lat/PI*180.0;
              c = mix(vec3(0.93,0.83,0.62),vec3(0.8,0.67,0.47),0.5+0.5*sin(la*0.33)*cos(la*0.11));
              c = mix(c, vec3(0.7,0.64,0.52), smoothstep(45.0,75.0,abs(la)));
              c = mix(c, vec3(1.0,0.93,0.76), exp(-la*la/60.0)*0.7);
              c *= pow(max(mu0,0.0),0.7)*0.8;
              if (edge > 0.5) { float t = -dot(p,uPole)/dot(uSun,uPole); if (t>0.0) c *= 1.0-0.85*ringTau(length(p+uSun*t)); }
              edge *= smoothstep(0.0,0.14,N.z);
              float zr = -dot(vec3(q,0.0),uPole)/(abs(uPole.z)<1e-4?1e-4:uPole.z); vec3 rp = vec3(q,zr); float tau = ringTau(length(rp));
              if (tau > 0.0 && (edge < 0.01 || zr > z)) {
                float sh = hit(rp,uSun,1.0) > 0.0 ? 0.04 : 1.0;
                vec3 rc = vec3(0.92,0.84,0.7)*(0.35+0.75*tau)*sh;
                c = mix(c*edge, rc, tau); edge = max(edge, tau);
              } else c *= edge;
              c /= max(edge,1e-3);
            #elif KIND == 3
              float la = lat/PI*180.0; vec3 pp = vec3(cos(lon)*cos(lat),sin(lon)*cos(lat),sin(lat));
              float n = fbm3(pp*2.2+4.0), d = smoothstep(0.47,0.62,n + 0.12*exp(-pow((la+18.0)/22.0,2.0)));
              c = mix(vec3(0.93,0.5,0.27), vec3(0.42,0.25,0.18), d*0.85);
              c = mix(c, vec3(1.0,0.97,0.93), smoothstep(72.0,77.0,-la+n*6.0)); c = mix(c, vec3(0.95,0.85,0.8), smoothstep(66.0,80.0,la)*0.6);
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
    }
  }
  /** Hide discs too small to resolve; the star renderer draws those as points. */
  show(pxPerRad: number, e: Ephemeris) { for (const [id, { mesh }] of this.mats) mesh.visible = e.bodies.get(id)!.radius * pxPerRad > 1.1; }
}
