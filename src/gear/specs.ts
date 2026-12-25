/** Real-world numbers. Lengths in metres and masses in kilograms unless a name says otherwise. */
export type ScopeId = 'refractor' | 'newtonian' | 'mak' | 'sct8' | 'sct14' | 'dob';
export type BaseId = 'tripod' | 'heavyTripod' | 'dobBase';
export type HeadId = 'altaz' | 'eq' | 'heavyEq';
export type FinderId = 'redDot' | 'bullseye' | 'finder850';
export type EyepieceId = 'e40' | 'e32' | 'e20' | 'e13' | 'e9' | 'e6';
export type FilterId = 'moonFilter' | 'uhcFilter';
export type PartKind = 'base' | 'head' | 'weight' | 'scope' | 'finder' | 'diagonal' | 'barlow' | 'eyepiece' | 'filter' | 'mask' | 'tool' | 'control';

export interface ScopeSpec {
  id: ScopeId; name: string; type: string; aperture: number; focal: number; mass: number; r: number; len: number;
  /** centre of mass of the bare tube ahead of its clamp */
  cg: number; diagonal: boolean; flip: 'mirror' | 'invert'; obstruction: number; spikes: boolean; note: string;
}
export const SCOPES: Record<ScopeId, ScopeSpec> = {
  refractor: { id: 'refractor', name: 'Larkspur 80', type: '80 mm refractor', aperture: 80, focal: 600, mass: 3.2, r: 0.045, len: 0.5, cg: 0.09, diagonal: true, flip: 'mirror', obstruction: 0, spikes: false, note: 'Small, light and sharp. Shows a wide patch of sky.' },
  newtonian: { id: 'newtonian', name: 'Heron 150', type: '150 mm Newtonian', aperture: 150, focal: 750, mass: 5.2, r: 0.091, len: 0.69, cg: -0.02, diagonal: false, flip: 'invert', obstruction: 0.31, spikes: true, note: 'Bright, wide views. The eyepiece is on the side of the tube.' },
  mak: { id: 'mak', name: 'Burrow 127', type: '127 mm Maksutov', aperture: 127, focal: 1500, mass: 3.4, r: 0.072, len: 0.33, cg: 0.03, diagonal: true, flip: 'mirror', obstruction: 0.35, spikes: false, note: 'A short tube with high magnification. Good for the Moon and planets.' },
  sct8: { id: 'sct8', name: 'Meridian 8', type: '8-inch Schmidt-Cassegrain', aperture: 203, focal: 2032, mass: 5.9, r: 0.115, len: 0.43, cg: 0.03, diagonal: true, flip: 'mirror', obstruction: 0.34, spikes: false, note: 'Good for almost everything: planets, clusters and nebulae.' },
  sct14: { id: 'sct14', name: 'Meridian 14', type: '14-inch Schmidt-Cassegrain', aperture: 356, focal: 3910, mass: 21, r: 0.197, len: 0.76, cg: 0.02, diagonal: true, flip: 'mirror', obstruction: 0.32, spikes: false, note: 'Collects three times as much light as the 8-inch, but weighs 21 kg.' },
  dob: { id: 'dob', name: 'Big Tub 8', type: '8-inch Dobsonian', aperture: 203, focal: 1200, mass: 9.5, r: 0.118, len: 1.16, cg: 0, diagonal: false, flip: 'invert', obstruction: 0.25, spikes: true, note: 'Sits on the ground. You push it by hand.' },
};
export interface HeadSpec { id: HeadId; name: string; payload: number; saddle: number; slip: number; weights: number; weightMass: number; weightStep: number; bar: [number, number] }
export const HEADS: Record<HeadId, HeadSpec> = {
  altaz: { id: 'altaz', name: 'alt-az head', payload: 9, saddle: 0, slip: 99, weights: 0, weightMass: 0, weightStep: 0, bar: [0, 0] },
  eq: { id: 'eq', name: 'equatorial mount', payload: 14, saddle: 0.16, slip: 1.2, weights: 2, weightMass: 5, weightStep: 0.056, bar: [0.1, 0.36] },
  heavyEq: { id: 'heavyEq', name: 'heavy equatorial mount', payload: 34, saddle: 0.2, slip: 4, weights: 3, weightMass: 10, weightStep: 0.076, bar: [0.1, 0.45] },
};
export const EYEPIECES: Record<EyepieceId, { f: number; afov: number; mass: number; name: string; r: number; h: number; band: number; shift: number }> = {
  e40: { f: 40, afov: 68, mass: 0.5, name: '40 mm wide-field', r: 0.031, h: 0.098, band: 0x3f7f5a, shift: 1.6 },
  e32: { f: 32, afov: 50, mass: 0.15, name: '32 mm Plössl', r: 0.0185, h: 0.058, band: 0x9a9a9a, shift: 0 },
  e20: { f: 20, afov: 68, mass: 0.22, name: '20 mm wide-field', r: 0.023, h: 0.068, band: 0xc58a2b, shift: -1.1 },
  e13: { f: 13, afov: 82, mass: 0.28, name: '13 mm ultra-wide', r: 0.026, h: 0.084, band: 0xb5462f, shift: 0.9 },
  e9: { f: 9, afov: 60, mass: 0.2, name: '9 mm planetary', r: 0.021, h: 0.074, band: 0x3a6ea5, shift: -0.6 },
  e6: { f: 6, afov: 82, mass: 0.24, name: '6 mm ultra-wide', r: 0.025, h: 0.088, band: 0x7a4a9c, shift: 0.5 },
};
export const FINDERS: Record<FinderId, { name: string; mass: number; power: number; field: number; apparent: number; aperture: number }> = {
  redDot: { name: 'red dot finder', mass: 0.1, power: 1, field: 34, apparent: 60, aperture: 7 },
  bullseye: { name: 'bullseye finder', mass: 0.3, power: 1, field: 30, apparent: 62, aperture: 7 },
  finder850: { name: '8x50 finder scope', mass: 0.6, power: 8, field: 6, apparent: 58, aperture: 50 },
};

/** How far one notch of the scroll wheel moves the focuser, in millimetres. `n` is the focal ratio and `rate` is notches a second. */
export const focusStep = (n: number, rate: number, slow = false) => { const sharp = 0.0011 * n * n, fine = sharp * 0.25, far = 0.4 * Math.max(0.35, n / 9), t = Math.min(1, Math.max(0, (rate - 5) / 14)); return slow ? fine / 3 : fine * (far / fine) ** (t * t * (3 - 2 * t)); };

export interface PartSpec { id: string; kind: PartKind; ref: string; name: string; mass: number; tip: string }
const part = (id: string, kind: PartKind, ref: string, name: string, mass: number, tip: string): PartSpec => ({ id, kind, ref, name, mass, tip });
export const PARTS: PartSpec[] = [
  part('tripod', 'base', 'tripod', 'tripod', 6, 'Steel legs for the lighter mounts.'),
  part('heavyTripod', 'base', 'heavyTripod', 'heavy tripod', 15, 'For the heavy equatorial mount.'),
  part('dobBase', 'base', 'dobBase', 'Dobsonian base', 11, 'A box that turns and rocks. Only fits the Big Tub 8.'),
  part('altaz', 'head', 'altaz', 'alt-az head', 2.4, 'Up, down, left, right.'),
  part('eq', 'head', 'eq', 'equatorial mount', 10, 'Turns with the sky once it is polar aligned.'),
  part('heavyEq', 'head', 'heavyEq', 'heavy equatorial mount', 24, 'The only mount here that can carry the 14-inch.'),
  part('w5a', 'weight', 'eq', '5 kg counterweight', 5, ''), part('w5b', 'weight', 'eq', '5 kg counterweight', 5, ''),
  part('w10a', 'weight', 'heavyEq', '10 kg counterweight', 10, ''), part('w10b', 'weight', 'heavyEq', '10 kg counterweight', 10, ''), part('w10c', 'weight', 'heavyEq', '10 kg counterweight', 10, ''),
  ...Object.values(SCOPES).map((s) => part(s.id, 'scope', s.id, `${s.name} telescope`, s.mass, `${s.type}. ${s.note}`)),
  ...Object.entries(FINDERS).map(([k, f]) => part(k, 'finder', k, f.name, f.mass, '')),
  part('diagonal', 'diagonal', 'diagonal', 'star diagonal', 0.35, 'Bends the light so you can look down into it.'),
  part('barlow', 'barlow', 'barlow', '2x Barlow', 0.2, 'Doubles any eyepiece.'),
  ...Object.entries(EYEPIECES).map(([k, e]) => part(k, 'eyepiece', k, `${e.name} eyepiece`, e.mass, '')),
  part('moonFilter', 'filter', 'moonFilter', 'Moon filter', 0.02, 'Dims the Moon, which can be too bright.'), part('uhcFilter', 'filter', 'uhcFilter', 'nebula filter', 0.02, 'Darkens the sky so nebulae stand out.'),
  part('mask', 'mask', 'mask', 'Bahtinov mask', 0.05, 'Clips over the front of the tube to help you focus.'),
  part('controller', 'control', 'controller', 'hand controller', 0.35, 'Plugs into an equatorial mount and drives its motors.'),
  part('headlamp', 'tool', 'headlamp', 'headlamp', 0.09, ''), part('flashlight', 'tool', 'flashlight', 'red flashlight', 0.14, ''), part('compass', 'tool', 'compass', 'compass', 0.06, ''),
];
export const PART = Object.fromEntries(PARTS.map((p) => [p.id, p])) as Record<string, PartSpec>;
/** Heavy or awkward things need both arms. Everything else fits in one hand. */
export const twoHanded = (id: string) => { const p = PART[id]; return !!p && (p.kind === 'base' || p.mass > 5); };
