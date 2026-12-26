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
  finder850: { name: '8x50 finder scope', mass: 0.6, power: 8, field: 7, apparent: 56, aperture: 50 },
};

/** How far one notch of the scroll wheel moves the focuser, in millimetres. `n` is the focal ratio and `rate` is notches a second. */
export const focusStep = (n: number, rate: number, slow = false) => { const sharp = 0.0011 * n * n, fine = sharp * 0.25, far = 0.4 * Math.max(0.35, n / 9), t = Math.min(1, Math.max(0, (rate - 5) / 14)); return slow ? fine / 3 : fine * (far / fine) ** (t * t * (3 - 2 * t)); };

/** How to use each piece of gear, shown on the Gear page of the Field Guide. Looked up by the part's own id first, then by its kind.
 *  To add gear, add one line here with short steps in the order you do them. */
export const HOW: Record<string, string[]> = {
  tripod: ['Carry it to the stone patio and set it down.', 'Level it with the bubble before you add weight.', 'It carries the alt-az head or the equatorial mount.'],
  heavyTripod: ['Carry it to the stone patio and set it down.', 'Level it with the bubble before you add weight.', 'Only the heavy equatorial mount fits on it.'],
  dobBase: ['Set it on the stone patio.', 'Lift the Big Tub 8 into it. Nothing else fits.', 'There is nothing to align. Push the tube to aim it.'],
  altaz: ['Fit it to the tripod and tighten the four hand screws.', 'It moves up, down, left and right.', 'Nudge it every minute or so, because the sky keeps moving.'],
  eq: ['Fit it to a level tripod and tighten the four hand screws.', 'Turn the tripod so the mount faces north. Use your watch or the compass.', 'Tilt it until the scale reads your latitude.', 'Look through the polar scope. Turn the bolts until Polaris sits in the small circle.', 'Put the weights on before the telescope, then balance it.'],
  weight: ['Slide it onto the bar before you fit the telescope.', 'A weight pulls harder further down the bar.', 'Unlock the mount and slide the weight until the telescope stays still by itself. Then lock it.', 'Take the telescope off before you take the weights off.'],
  scope: ['Fit it to its mount, then tighten it.', 'Take the dust cap off the front.', 'Give it time outside. The view steadies as the telescope cools.'],
  refractor: ['Fit it to the alt-az head.', 'Add the star diagonal, then an eyepiece.', 'Take the dust cap off the front.', 'Start with the 32 mm eyepiece. It shows the most sky.'],
  newtonian: ['Put two weights on the equatorial mount first.', 'Fit the telescope and balance it.', 'The eyepiece goes in the side of the tube. No star diagonal is needed.', 'Take the dust cap off the front.', 'Check that the mirrors are lined up. A blurred star should have its dark hole in the middle.'],
  mak: ['Fit it to the alt-az head.', 'Add the star diagonal, then an eyepiece.', 'Take the dust cap off the front.', 'It magnifies a lot and shows a small patch of sky, so always start with the finder.'],
  dob: ['Lift it into the Dobsonian base.', 'Put a finder and an eyepiece on. No star diagonal is needed.', 'Take the dust cap off the front.', 'Push the tube to aim it.'],
  finder: ['Clip it to the top of the tube.', 'Centre something bright in the main eyepiece first.', 'Then centre the same thing in the finder with its screws. Now both point at the same place.'],
  diagonal: ['Push it into the back of the telescope and tighten the screw.', 'The eyepiece goes into the top of it.', 'It flips the view left to right.'],
  barlow: ['Push it in where the eyepiece goes.', 'Put the eyepiece into the Barlow. It doubles the magnification.', 'Use it on nights when the stars look steady.'],
  eyepiece: ['Start with a long one, such as 32 mm. It shows more sky, so things are easier to find.', 'Then change to a shorter one to magnify more.', 'Focus again after every change.', 'Magnification is the length of the telescope divided by the number on the eyepiece.'],
  moonFilter: ['Screw it into the bottom of an eyepiece.', 'Use it when the Moon is so bright that it is hard to look at.'],
  uhcFilter: ['Screw it into the bottom of an eyepiece.', 'Use it on glowing gas, such as the Orion Nebula or the Ring Nebula.', 'It does not help with galaxies or star clusters.'],
  mask: ['Point at a bright star.', 'Clip it over the front of the tube. The star grows three spikes.', 'Turn the focuser until the middle spike sits exactly between the other two.', 'Take it off before you go on.'],
  controller: ['Polar align the mount first.', 'Plug the lead into the mount.', 'Pick a bright star. The mount turns to it, but it will be a little off.', 'Centre the star in the eyepiece and confirm. After that you can pick anything on the list.'],
  headlamp: ['It has a red light and a white light.', 'Use red outside. White light ruins your night vision for many minutes.'],
  flashlight: ['It only shines red, so it is safe to use in the dark.'],
  compass: ['Hold it flat. The star on the dial shows true north, and N shows where the magnet points.', 'It gets you close to north. The polar scope does the rest.'],
};
export const howTo = (p: PartSpec) => HOW[p.id] ?? HOW[p.kind] ?? [];
HOW.heavyEq = [...HOW.eq];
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
