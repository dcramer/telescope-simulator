import messier from '../data/messier.json';
import type { BodyId } from './ephem';

export type Kind = 'moon' | 'planet' | 'double' | 'open' | 'globular' | 'nebula' | 'planetary' | 'galaxy' | 'star';
export interface Target {
  id: string; name: string; sub: string; kind: Kind; ra: number; dec: number; body?: BodyId; mag: number;
  /** apparent size in arcminutes */
  size: number; power: string; see: string; filter?: 'uhc' | 'moon';
}
const M = messier as unknown as Record<string, [number, number, number]>;
const m = (id: string, name: string, kind: Kind, size: number, power: string, see: string, filter?: 'uhc'): Target =>
  ({ id, name, sub: id, kind, ra: M[id][0], dec: M[id][1], mag: M[id][2], size, power, see, filter });
const p = (body: BodyId, size: number, power: string, see: string): Target => ({ id: body, name: body, sub: body === 'Moon' ? 'Our satellite' : 'Planet', kind: body === 'Moon' ? 'moon' : 'planet', body, ra: 0, dec: 0, mag: 0, size, power, see, filter: body === 'Moon' ? 'moon' : undefined });

export const TARGETS: Target[] = [
  p('Moon', 31, 'Any', 'Follow the terminator, where low sun throws crater walls into long relief.'),
  p('Jupiter', 0.7, '100x and up', 'Two dark belts, and four moons strung out in a line. Come back in an hour and they have moved.'),
  p('Saturn', 0.7, '100x and up', 'The rings, the shadow the globe casts on them, and Titan off to one side.'),
  p('Mars', 0.3, '150x and up', 'A small rust disc with dark markings and a bright polar cap. Wait for the air to steady.'),
  p('Venus', 0.5, '50x and up', 'No surface detail at all, only a phase like a tiny Moon.'),
  p('Uranus', 0.06, '150x and up', 'A tiny pale green dot that refuses to look like a star.'),
  p('Neptune', 0.04, '200x and up', 'Smaller and bluer still. Finding it is the achievement.'),
  { id: 'Albireo', name: 'Albireo', sub: 'Beta Cygni', kind: 'double', ra: 292.6803, dec: 27.9597, mag: 3.1, size: 0.6, power: '30x to 100x', see: 'One gold star and one blue, side by side. The best colour contrast in the sky.' },
  { id: 'Mizar', name: 'Mizar and Alcor', sub: 'Zeta Ursae Majoris', kind: 'double', ra: 200.9814, dec: 54.9254, mag: 2.2, size: 12, power: '50x and up', see: 'Alcor shows without a telescope. Mizar itself then splits into two.' },
  { id: 'Almach', name: 'Almach', sub: 'Gamma Andromedae', kind: 'double', ra: 30.9748, dec: 42.3297, mag: 2.3, size: 0.2, power: '80x and up', see: 'Albireo in miniature: a gold primary with a close blue companion.' },
  { id: 'DoubleDouble', name: 'The Double Double', sub: 'Epsilon Lyrae', kind: 'double', ra: 281.09, dec: 39.6415, mag: 4.7, size: 3.5, power: '150x and up', see: 'Two stars at low power. At high power, in steady air, each one is itself a pair.' },
  m('M45', 'The Pleiades', 'open', 110, 'Lowest you have', 'Too big for high power. Use the widest eyepiece and let it fill the field.'),
  { id: 'NGC869', name: 'The Double Cluster', sub: 'NGC 869 and 884', kind: 'open', ra: 35.15, dec: 57.14, mag: 4.3, size: 60, power: 'Under 60x', see: 'Two rich clusters in one field, with a few orange stars among the blue.' },
  m('M44', 'The Beehive', 'open', 95, 'Lowest you have', 'A loose swarm of bright stars, plain to the eye as a smudge in Cancer.'),
  m('M11', 'The Wild Duck Cluster', 'open', 14, '80x to 120x', 'A dense wedge of faint stars with one bright one near the tip.'),
  m('M35', 'M35', 'open', 28, '40x to 80x', 'An even scatter of stars at the feet of Gemini.'),
  m('M13', 'The Great Hercules Cluster', 'globular', 20, '100x and up', 'A round glow in a small scope. With eight inches it breaks into hundreds of stars.'),
  m('M22', 'M22', 'globular', 24, '100x and up', 'Larger and looser than M13, low in the south in summer.'),
  m('M5', 'M5', 'globular', 20, '100x and up', 'A bright, tight core with chains of stars running out of it.'),
  m('M15', 'M15', 'globular', 14, '100x and up', 'One of the densest cores known, almost a point.'),
  m('M42', 'The Orion Nebula', 'nebula', 65, '40x to 120x', 'Grey-green wings around the Trapezium, four newborn stars in a tight box.', 'uhc'),
  m('M8', 'The Lagoon Nebula', 'nebula', 60, 'Under 80x', 'A cloud split by a dark lane, with a cluster on one side.', 'uhc'),
  m('M17', 'The Swan Nebula', 'nebula', 30, '50x to 100x', 'A bright bar with a hook at one end, like a swan on water.', 'uhc'),
  m('M1', 'The Crab Nebula', 'nebula', 7, '80x to 120x', 'A faint oval. This is what is left of a star that blew up in 1054.', 'uhc'),
  m('M57', 'The Ring Nebula', 'planetary', 1.6, '100x and up', 'A tiny smoke ring between two stars in Lyra.', 'uhc'),
  m('M27', 'The Dumbbell Nebula', 'planetary', 8, '60x to 120x', 'A bright apple core, and the easiest planetary nebula there is.', 'uhc'),
  { id: 'NGC7662', name: 'The Blue Snowball', sub: 'NGC 7662', kind: 'planetary', ra: 351.475, dec: 42.535, mag: 8.3, size: 0.5, power: '150x and up', see: 'A star that will not focus, because it is a small blue-green disc.', filter: 'uhc' },
  m('M31', 'The Andromeda Galaxy', 'galaxy', 180, 'Lowest you have', 'The light left 2.5 million years ago. Look for the small companion M32 beside the core.'),
  m('M33', 'The Triangulum Galaxy', 'galaxy', 60, 'Lowest you have', 'Big and very faint. Turn off every light in the yard.'),
  m('M51', 'The Whirlpool Galaxy', 'galaxy', 11, '60x to 120x', 'Two fuzzy cores nearly touching. Dark skies and eight inches start to show the spiral.'),
  m('M81', "Bode's Galaxy and the Cigar", 'galaxy', 40, '40x to 80x', 'M81 is a soft oval and M82 a bright streak. Both fit in one low-power field.'),
  m('M104', 'The Sombrero Galaxy', 'galaxy', 9, '80x to 150x', 'A thin spindle cut by a dark dust lane.'),
];

export const KIND_LABEL: Record<Kind, string> = { moon: 'Moon', planet: 'Planet', double: 'Double star', open: 'Open cluster', globular: 'Globular cluster', nebula: 'Nebula', planetary: 'Planetary nebula', galaxy: 'Galaxy', star: 'Star' };

/** [ra, dec, [east", north", mag, colour index][]] replaces catalogue stars that the survey blends together. */
export const MULTIPLES: [number, number, [number, number, number, number][]][] = [
  [292.6803, 27.9597, [[0, 0, 3.05, 1.25], [28.1, 20.4, 5.1, -0.18]]],
  [200.9814, 54.9254, [[0, 0, 2.2, 0.06], [6.5, -12.8, 3.9, 0.12]]],
  [30.9748, 42.3297, [[0, 0, 2.2, 1.5], [8.6, 4.4, 4.9, -0.1]]],
  [281.0848, 39.6701, [[0, 0, 5.0, 0.16], [-0.6, 2.25, 6.1, 0.18]]],
  [281.0951, 39.6129, [[0, 0, 5.2, 0.17], [2.3, 0.6, 5.4, 0.2]]],
  [83.8186, -5.3897, [[0, 0, 5.1, -0.05], [-9.5, 8.6, 6.7, 0], [-4.8, 16.1, 8.0, 0.1], [11.7, 6.5, 6.7, 0]]],
  [113.65, 31.8883, [[0, 0, 1.9, 0.03], [4.3, 3.5, 3.0, 0.04]]],
];

/** Clusters whose members are too faint for the catalogue: ra, dec, count, core radius', extent', brightest, faintest, king? */
export const CLUSTERS: { ra: number; dec: number; n: number; core: number; r: number; m0: number; m1: number; king?: boolean; red?: number }[] = [
  { ra: 34.75, dec: 57.13, n: 210, core: 6, r: 17, m0: 7.6, m1: 13.2, red: 0.02 },
  { ra: 35.6, dec: 57.14, n: 170, core: 7, r: 17, m0: 8, m1: 13.2, red: 0.03 },
  { ra: M.M44[0], dec: M.M44[1], n: 90, core: 26, r: 50, m0: 8.6, m1: 12.6, red: 0.05 },
  { ra: M.M45[0], dec: M.M45[1], n: 120, core: 32, r: 60, m0: 8.6, m1: 13 },
  { ra: M.M11[0], dec: M.M11[1], n: 420, core: 3.2, r: 8, m0: 10.6, m1: 14, red: 0.05 },
  { ra: M.M35[0], dec: M.M35[1], n: 190, core: 9, r: 16, m0: 8.6, m1: 13 },
  { ra: M.M13[0], dec: M.M13[1], n: 1900, core: 1.0, r: 10, m0: 11.7, m1: 15, king: true, red: 0.3 },
  { ra: M.M22[0], dec: M.M22[1], n: 1700, core: 1.6, r: 13, m0: 11, m1: 14.8, king: true, red: 0.3 },
  { ra: M.M5[0], dec: M.M5[1], n: 1700, core: 0.8, r: 10, m0: 11.9, m1: 15, king: true, red: 0.3 },
  { ra: M.M15[0], dec: M.M15[1], n: 1300, core: 0.4, r: 7, m0: 12.4, m1: 15.2, king: true, red: 0.3 },
  { ra: M.M8[0] + 0.22, dec: M.M8[1], n: 70, core: 5, r: 9, m0: 7.2, m1: 12 },
  { ra: M.M42[0], dec: M.M42[1], n: 60, core: 9, r: 22, m0: 9.5, m1: 13.5 },
];

export interface Smudge { id: string; kind: number; ra: number; dec: number; half: number; pa: number; p: [number, number, number, number]; gain: number; tint?: [number, number, number]; line?: number }
/** Extended objects. kind: 0 galaxy(axis ratio, core, spiral, dust) 1 ring 2 dumbbell 3 globular glow 4 M42 5 cloud(seed, bar, lane) 6 crab 7 disc */
export const SMUDGES: Smudge[] = [
  { id: 'M31', kind: 0, ra: M.M31[0], dec: M.M31[1], half: 95, pa: 35, p: [0.27, 0.05, 0.15, 0.7], gain: 0.75 },
  { id: 'M32', kind: 0, ra: 10.674, dec: 40.865, half: 5, pa: 170, p: [0.8, 0.12, 0, 0], gain: 0.8 },
  { id: 'M110', kind: 0, ra: 10.092, dec: 41.685, half: 10, pa: 170, p: [0.55, 0.3, 0, 0], gain: 0.2 },
  { id: 'M33', kind: 0, ra: M.M33[0], dec: M.M33[1], half: 34, pa: 23, p: [0.62, 0.12, 0.8, 0], gain: 0.11 },
  { id: 'M51', kind: 0, ra: M.M51[0], dec: M.M51[1], half: 6, pa: 30, p: [0.85, 0.09, 1, 0], gain: 0.42 },
  { id: 'M51b', kind: 0, ra: 202.498, dec: 47.266, half: 2.2, pa: 80, p: [0.8, 0.16, 0, 0], gain: 0.42 },
  { id: 'M81', kind: 0, ra: M.M81[0], dec: M.M81[1], half: 12, pa: 157, p: [0.52, 0.08, 0.4, 0], gain: 0.55 },
  { id: 'M82', kind: 0, ra: 148.968, dec: 69.68, half: 6, pa: 65, p: [0.26, 0.3, 0, 0.5], gain: 0.55 },
  { id: 'M104', kind: 0, ra: M.M104[0], dec: M.M104[1], half: 4.5, pa: 90, p: [0.36, 0.13, 0, 1], gain: 0.75 },
  { id: 'M57', kind: 1, ra: M.M57[0], dec: M.M57[1], half: 1.1, pa: 60, p: [0.78, 0, 0, 0], gain: 0.75, tint: [0.75, 1, 0.95], line: 1 },
  { id: 'M27', kind: 2, ra: M.M27[0], dec: M.M27[1], half: 5.2, pa: 30, p: [0, 0, 0, 0], gain: 0.5, tint: [0.8, 1, 0.95], line: 1 },
  { id: 'M13', kind: 3, ra: M.M13[0], dec: M.M13[1], half: 11, pa: 0, p: [0.1, 0, 0, 0], gain: 0.75 },
  { id: 'M22', kind: 3, ra: M.M22[0], dec: M.M22[1], half: 14, pa: 0, p: [0.13, 0, 0, 0], gain: 0.6 },
  { id: 'M5', kind: 3, ra: M.M5[0], dec: M.M5[1], half: 11, pa: 0, p: [0.08, 0, 0, 0], gain: 0.8 },
  { id: 'M15', kind: 3, ra: M.M15[0], dec: M.M15[1], half: 8, pa: 0, p: [0.055, 0, 0, 0], gain: 1 },
  { id: 'M11', kind: 3, ra: M.M11[0], dec: M.M11[1], half: 8, pa: 0, p: [0.4, 0, 0, 0], gain: 0.12 },
  { id: 'M42', kind: 4, ra: 83.8186, dec: -5.3897, half: 38, pa: 0, p: [0, 0, 0, 0], gain: 1.15, tint: [0.78, 1, 0.9], line: 1 },
  { id: 'M8', kind: 5, ra: M.M8[0], dec: M.M8[1], half: 34, pa: 100, p: [3, 0.5, 1, 0], gain: 0.36, tint: [0.88, 1, 0.95], line: 1 },
  { id: 'M17', kind: 5, ra: M.M17[0], dec: M.M17[1], half: 15, pa: 110, p: [8, 0.2, 0, 0], gain: 0.5, tint: [0.88, 1, 0.95], line: 1 },
  { id: 'M1', kind: 6, ra: M.M1[0], dec: M.M1[1], half: 4.6, pa: 125, p: [0, 0, 0, 0], gain: 0.3, line: 0.5 },
  { id: 'NGC7662', kind: 7, ra: 351.475, dec: 42.535, half: 0.4, pa: 0, p: [0, 0, 0, 0], gain: 1.6, tint: [0.55, 0.95, 1], line: 1 },
];
