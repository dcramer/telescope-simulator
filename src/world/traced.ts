/**
 * Traced light for the yard. `tools/bake-light.mjs` fires rays through the yard from a grid of points and stores how much
 * sky each point sees and how much light the lamps send there by bouncing off things. Every material reads it here.
 */
import * as THREE from 'three';

export const GRID = { x0: -13.2, y0: -0.12, z0: -11, nx: 67, ny: 16, nz: 65, s: 0.4, h: 0.36 };
/** What is stored, in order: the sky, then the bounced light of each group of lamps. */
export const LAYERS = ['sky', 'strings', 'porch', 'shed'] as const;
const G = GRID, blank = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); blank.needsUpdate = true;
export const light = { tYard: { value: blank as THREE.Data3DTexture }, uYardOn: { value: 0 }, uYardScale: { value: new THREE.Vector4(1, 1, 1, 1) }, uYardLamp: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uYardMoon: { value: new THREE.Vector3() } };

export async function loadTraced(base: string) {
  try {
    const b = await (await fetch(base + 'yard-light.bin')).arrayBuffer(), n = G.nx * G.ny * G.nz * 4 * 4; if (b.byteLength !== 16 + n) return;
    const t = new THREE.Data3DTexture(new Uint8Array(b, 16), G.nx, G.ny, G.nz * 4); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; light.tYard.value = t; light.uYardScale.value.fromArray(new Float32Array(b, 0, 4)); light.uYardOn.value = 1;
  } catch { /* the yard still works without it, only flatter */ }
}
const f = (n: number) => n.toFixed(4);
const HEAD = /* glsl */ `
uniform highp sampler3D tYard; uniform float uYardOn; uniform vec4 uYardScale; uniform vec3 uYardLamp[3]; uniform vec3 uYardMoon;
vec3 yardAt(vec3 p){ return (p-vec3(${f(G.x0)},${f(G.y0)},${f(G.z0)}))/vec3(${f(G.s)},${f(G.h)},${f(G.s)}); }
vec4 yardGet(vec3 c, float layer){ c = clamp(c, vec3(0.0), vec3(${f(G.nx - 1)},${f(G.ny - 1)},${f(G.nz - 1)})); vec4 v = texture(tYard, (c+vec3(0.5,0.5,0.5+layer*${f(G.nz)}))/vec3(${f(G.nx)},${f(G.ny)},${f(G.nz * 4)})); float a = v.a*v.a; return vec4((v.rgb*2.0-1.0)*2.0*a, a); }
float yardE(vec4 v, vec3 n){ return max(0.0, v.a+dot(v.rgb,n)); }
`;
const BLOCK = /* glsl */ `
{
  vec3 yV = -vViewPosition*mat3(viewMatrix), yP = cameraPosition+yV, yN = geometryNormal*mat3(viewMatrix), yR = reflect(normalize(yV), yN), yC = yardAt(yP+yN*0.24);
  float yIn = uYardOn*step(-0.6,yC.x)*step(yC.x,${f(G.nx - 0.4)})*step(-0.6,yC.z)*step(yC.z,${f(G.nz - 0.4)})*(1.0-smoothstep(${f(G.ny - 3)},${f(G.ny - 1)},yC.y));
  if (yIn > 0.0) {
    vec4 yS = yardGet(yC,0.0)*uYardScale.x, y1 = yardGet(yC,1.0)*uYardScale.y, y2 = yardGet(yC,2.0)*uYardScale.z, y3 = yardGet(yC,3.0)*uYardScale.w;
    float open = 0.5+0.5*yN.y, k = mix(1.0, clamp((yardE(yS,yN)+0.05)/(open+0.11), 0.0, 1.25), yIn);
    irradiance *= k;
    vec3 yB = (uYardLamp[0]*yardE(y1,yN)+uYardLamp[1]*yardE(y2,yN)+uYardLamp[2]*yardE(y3,yN)+uYardMoon*yS.a*(1.0-0.75*open))*yIn;
    irradiance += yB;
    #if defined( RE_IndirectSpecular )
      float kr = mix(1.0, clamp((yardE(yS,yR)+0.04)/(0.55+0.5*yR.y), 0.0, 1.1), yIn);
      vec3 yG = (uYardLamp[0]*yardE(y1,yR)+uYardLamp[1]*yardE(y2,yR)+uYardLamp[2]*yardE(y3,yR))*0.318*yIn;
      radiance = radiance*kr+yG; clearcoatRadiance = clearcoatRadiance*kr+yG;
    #endif
  }
}
`;
/** How strongly the finished surface mirrors its surroundings goes into alpha, for the reflection pass. */
const GLOSS = /* glsl */ `
#if defined( STANDARD ) && defined( OPAQUE )
{ float yF0 = mix(0.04, dot(material.specularColor, vec3(0.333)), metalnessFactor), yNV = saturate(dot(geometryNormal, geometryViewDir)), yRo = material.roughness;
  float yG = (yF0+(1.0-yF0)*pow(1.0-yNV,5.0)*(1.0-yRo*0.6))*pow(1.0-smoothstep(0.08,0.85,yRo),1.4);
  #ifdef USE_CLEARCOAT
    yG = max(yG, material.clearcoat*(0.04+0.96*pow(1.0-yNV,5.0))*(1.0-smoothstep(0.1,0.7,material.clearcoatRoughness)));
  #endif
  gl_FragColor.a = 1.0-clamp(yG,0.0,0.95); }
#endif
`;
/** Window glass: clear face on, a mirror at a glancing angle. Indoors the room's reflection is drawn by `things.glass`, so nothing is added here. */
const PANE = /* glsl */ `
{ float yNV = abs(dot(geometryNormal, geometryViewDir)), yF = 0.08+0.92*pow(1.0-yNV,5.0); float yOut = step(-10.085, cameraPosition.z)+step(cameraPosition.z, -17.92); gl_FragColor = vec4(reflectedLight.indirectSpecular*yOut, (1.0-yF)*0.96); }
`;
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
export function traced(s: Shader, pane = false) {
  if (!s.fragmentShader.includes('#include <lights_fragment_end>')) return; Object.assign(s.uniforms, light);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <lights_fragment_end>', BLOCK + '#include <lights_fragment_end>').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + (pane ? PANE : GLOSS));
}
// Every lit material uses the traced light unless it brings its own shader changes, and those call traced() themselves.
for (const M of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial]) M.prototype.onBeforeCompile = function (s) { traced(s); };

const NOISE = /* glsl */ `
float yHash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float yNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(yHash(i),yHash(i+vec2(1,0)),f.x), mix(yHash(i+vec2(0,1)),yHash(i+vec2(1,1)),f.x), f.y); }
`;
/** Night dew: flat outdoor surfaces go dark and shiny in patches, and mirror whatever stands on them. */
export function damp<T extends THREE.MeshStandardMaterial>(m: T, amount: number) {
  m.onBeforeCompile = (s) => { traced(s); s.fragmentShader = s.fragmentShader.replace('void main() {', NOISE + 'void main() {')
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 dP = cameraPosition-vViewPosition*mat3(viewMatrix), dN = normalize(vNormal)*mat3(viewMatrix); float dw = 0.55*yNoise(dP.xz*0.9+3.0)+0.3*yNoise(dP.xz*2.7)+0.15*yNoise(dP.xz*9.0);
      dw = (0.35+0.65*smoothstep(0.38,0.62,dw))*smoothstep(0.6,0.95,dN.y)*${amount.toFixed(3)}; roughnessFactor = mix(roughnessFactor, 0.13, dw); diffuseColor.rgb *= 1.0-0.4*dw;`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, dw*0.75));'); };
  m.customProgramCacheKey = () => 'damp' + amount; return m;
}
/** Mowing stripes and thicker, greener patches, shared by the blades and the soil under them. */
export const LAWN = NOISE + /* glsl */ `float lawnTone(vec2 p){ float s = sin((p.x*0.94+p.y*0.34)*5.2); return (1.0+0.13*smoothstep(-0.35,0.35,s)-0.065)*(0.74+0.36*yNoise(p*0.42+7.0)+0.2*yNoise(p*1.7)); }`;
export function lawnSoil<T extends THREE.Material>(m: T) { m.onBeforeCompile = (s) => { traced(s); s.fragmentShader = s.fragmentShader.replace('void main() {', LAWN + 'void main() {').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= lawnTone((cameraPosition-vViewPosition*mat3(viewMatrix)).xz);'); }; m.customProgramCacheKey = () => 'soil'; return m; }

/** Window glass that shows what is behind it and reflects what is in front. */
export function pane() {
  const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.03, transparent: true, side: THREE.DoubleSide, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });
  m.onBeforeCompile = (s) => traced(s, true); m.customProgramCacheKey = () => 'pane'; return m;
}
