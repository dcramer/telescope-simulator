import * as THREE from 'three';
import { recipes } from '../core/surfaces';

const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(o);
let made: ReturnType<typeof make> | null = null;
function make() {
  const powder = recipes.powder(), brushed = recipes.brushed(), wood = recipes.planks(3, [0.5, 0.37, 0.24], [0.62, 0.48, 0.33], 0.0);
  powder.normalMap.repeat.set(3, 3); powder.roughnessMap.repeat.set(3, 3);
  const pc = (color: number, r: number, m = 0) => phys({ color, roughness: r, metalness: m, normalMap: powder.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: powder.roughnessMap });
  return {
    white: phys({ color: 0xe9e8e3, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12 }), pearl: phys({ color: 0x27415e, roughness: 0.35, metalness: 0.45, clearcoat: 0.9, clearcoatRoughness: 0.08 }),
    orange: phys({ color: 0xc9531c, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.15 }), green: phys({ color: 0x23483c, roughness: 0.38, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.1 }), gunmetal: phys({ color: 0x2b2f36, roughness: 0.3, metalness: 0.6, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    black: pc(0x17181a, 0.62), blackGloss: phys({ color: 0x0e0f11, roughness: 0.28, clearcoat: 0.4 }), cream: pc(0xdad7cc, 0.55), grey: pc(0x70757b, 0.55, 0.2),
    anod: phys({ color: 0x9c2f22, roughness: 0.3, metalness: 0.85 }), anodBlue: phys({ color: 0x27548a, roughness: 0.3, metalness: 0.85 }), gold: phys({ color: 0xc79a4b, roughness: 0.3, metalness: 0.95 }),
    steel: phys({ color: 0xc9ccd0, roughness: 0.42, metalness: 1, normalMap: brushed.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) }), chrome: phys({ color: 0xe4e6ea, roughness: 0.13, metalness: 1 }), iron: pc(0x33363b, 0.5, 0.6),
    rubber: phys({ color: 0x101011, roughness: 0.93 }), plastic: phys({ color: 0x1c1d20, roughness: 0.5 }), flock: phys({ color: 0x040405, roughness: 1, side: THREE.DoubleSide }),
    glass: phys({ color: 0x0b1420, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 300, specularIntensity: 1, envMapIntensity: 1.5 }),
    corrector: phys({ color: 0x9fc4b4, roughness: 0.02, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 300, iridescenceThicknessMaximum: 340, depthWrite: false, envMapIntensity: 2 }),
    mirror: phys({ color: 0xf2f5f8, roughness: 0.02, metalness: 1, envMapIntensity: 1.3 }), redGlow2: phys({ color: 0xd8321c, roughness: 0.45, emissive: 0xff2a12, emissiveIntensity: 0.05 }), redGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.1) }), bubble: phys({ color: 0xb9e04a, roughness: 0.08, emissive: 0x3c5a08, emissiveIntensity: 0.35, clearcoat: 1 }), air: phys({ color: 0xf6ffd8, roughness: 0.05, emissive: 0x90b040, emissiveIntensity: 0.35 }),
    ply: phys({ ...wood, roughness: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.35 }), laminate: pc(0x1d2024, 0.5), teflon: phys({ color: 0xe6e6e2, roughness: 0.5 }), white2: phys({ color: 0xf4f2ea, roughness: 0.5 }), foam: phys({ ...recipes.foam(), roughness: 1 }),
  };
}
export const mats = () => (made ??= make());
