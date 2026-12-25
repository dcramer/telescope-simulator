import * as THREE from 'three';
export async function loadSkyTextures(base: string, progress?: () => void) {
  const l = new THREE.TextureLoader();
  const get = async (f: string, srgb: boolean, mips = true) => {
    const t = await l.loadAsync(base + f); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 4; progress?.(); return t;
  };
  const [milky, color, sx, sy] = await Promise.all([get('milkyway.webp', true, false), get('moon-color.webp', true), get('moon-slope-x.webp', false), get('moon-slope-y.webp', false)]);
  return { milky, color, sx, sy };
}
