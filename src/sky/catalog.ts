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
const p = (body: BodyId, size: number, power: string, see: string): Target => ({ id: body, name: body, sub: body === 'Moon' ? 'Earth’s moon' : 'Planet', kind: body === 'Moon' ? 'moon' : 'planet', body, ra: 0, dec: 0, mag: 0, size, power, see, filter: body === 'Moon' ? 'moon' : undefined });

export const TARGETS: Target[] = [
  p('Moon', 31, 'Any', 'Look along the line between the light and dark sides. The shadows are longest there, so craters are easiest to see.'),
  p('Jupiter', 0.7, '100x and up', 'Two dark stripes across the planet, and up to four moons in a line beside it. The moons move from hour to hour.'),
  p('Saturn', 0.7, '100x and up', 'The rings, and its biggest moon, Titan, as a small dot nearby.'),
  p('Mars', 0.3, '150x and up', 'A small orange disc. When the air is steady you can see dark patches and a white polar cap.'),
  p('Venus', 0.5, '50x and up', 'Bright white, with no surface detail. It has phases, like the Moon.'),
  p('Uranus', 0.06, '150x and up', 'A tiny pale blue-green disc. Stars stay points, so this is how you tell it apart.'),
  p('Neptune', 0.04, '200x and up', 'A very small blue dot. It is hard to find and shows no detail.'),
  { id: 'Polaris', name: 'Polaris', sub: 'the North Star', kind: 'double', ra: 37.9546, dec: 89.2641, mag: 2, size: 0.3, power: '80x and up', see: 'It is due north and does not seem to move all night. A telescope shows a faint second star beside it.' },
  { id: 'Albireo', name: 'Albireo', sub: 'Beta Cygni', kind: 'double', ra: 292.6803, dec: 27.9597, mag: 3.1, size: 0.6, power: '30x to 100x', see: 'One gold star and one blue star, side by side.' },
  { id: 'Mizar', name: 'Mizar and Alcor', sub: 'Zeta Ursae Majoris', kind: 'double', ra: 200.9814, dec: 54.9254, mag: 2.2, size: 12, power: '50x and up', see: 'You can see Mizar and Alcor without a telescope. Through one, Mizar turns out to be two stars.' },
  { id: 'Almach', name: 'Almach', sub: 'Gamma Andromedae', kind: 'double', ra: 30.9748, dec: 42.3297, mag: 2.3, size: 0.2, power: '80x and up', see: 'A gold star with a smaller blue star close beside it.' },
  { id: 'DoubleDouble', name: 'The Double Double', sub: 'Epsilon Lyrae', kind: 'double', ra: 281.09, dec: 39.6415, mag: 4.7, size: 3.5, power: '150x and up', see: 'At low power you see two stars. At high power, each of them is a pair.' },
  m('M45', 'The Pleiades', 'open', 110, 'Lowest you have', 'A big, bright group of young blue stars. Use your lowest power to fit most of it in.'),
  { id: 'NGC869', name: 'The Double Cluster', sub: 'NGC 869 and 884', kind: 'open', ra: 35.15, dec: 57.14, mag: 4.3, size: 60, power: 'Under 60x', see: 'Two star clusters side by side. Look for a few orange stars among the blue ones.' },
  m('M44', 'The Beehive', 'open', 95, 'Lowest you have', 'A wide, loose group of stars. In a dark place you can see it without a telescope, as a faint patch.'),
  m('M11', 'The Wild Duck Cluster', 'open', 14, '80x to 120x', 'Hundreds of faint stars packed close together, with one brighter star among them.'),
  m('M35', 'M35', 'open', 28, '40x to 80x', 'A large group of stars, spread out evenly.'),
  m('M13', 'The Great Hercules Cluster', 'globular', 20, '100x and up', 'A ball of several hundred thousand stars. A small telescope shows a round glow. An 8-inch shows many separate stars.'),
  m('M22', 'M22', 'globular', 24, '100x and up', 'A ball of stars, bigger than M13 and less tightly packed. It stays low in the south.'),
  m('M5', 'M5', 'globular', 20, '100x and up', 'A ball of stars with a bright centre.'),
  m('M15', 'M15', 'globular', 14, '100x and up', 'A ball of stars with a very small, bright centre.'),
  m('M42', 'The Orion Nebula', 'nebula', 65, '40x to 120x', 'A glowing cloud where stars are forming. Four young stars, called the Trapezium, sit close together in the middle.', 'uhc'),
  m('M8', 'The Lagoon Nebula', 'nebula', 60, 'Under 80x', 'A large glowing cloud with a dark band across it and a group of stars beside it.', 'uhc'),
  m('M17', 'The Swan Nebula', 'nebula', 30, '50x to 100x', 'A bright bar with a hook at one end. Some people see a swan, others a number 2.', 'uhc'),
  m('M1', 'The Crab Nebula', 'nebula', 7, '80x to 120x', 'A faint oval patch. It is what is left of a star that people saw explode in 1054.', 'uhc'),
  m('M57', 'The Ring Nebula', 'planetary', 1.6, '100x and up', 'A small grey ring. It is gas thrown off by a dying star.', 'uhc'),
  m('M27', 'The Dumbbell Nebula', 'planetary', 8, '60x to 120x', 'Gas thrown off by a dying star, shaped like an apple core. It is one of the easiest to see.', 'uhc'),
  { id: 'NGC7662', name: 'The Blue Snowball', sub: 'NGC 7662', kind: 'planetary', ra: 351.475, dec: 42.535, mag: 8.3, size: 0.5, power: '150x and up', see: 'A tiny blue-green disc. At low power it looks like a star that is out of focus.', filter: 'uhc' },
  m('M31', 'The Andromeda Galaxy', 'galaxy', 180, 'Lowest you have', 'The nearest big galaxy. A long oval glow, with a smaller galaxy, M32, beside its centre. Its light took 2.5 million years to get here.'),
  m('M33', 'The Triangulum Galaxy', 'galaxy', 60, 'Lowest you have', 'Big but very faint. Every light has to be off.'),
  m('M51', 'The Whirlpool Galaxy', 'galaxy', 11, '60x to 120x', 'Two small fuzzy patches, almost touching. In the 14-inch, look for the spiral shape.'),
  m('M81', "Bode's Galaxy and the Cigar", 'galaxy', 40, '40x to 80x', 'Two galaxies that fit in one low-power view. M81 is a soft oval and M82 is a thin streak.'),
  m('M104', 'The Sombrero Galaxy', 'galaxy', 9, '80x to 150x', 'A thin streak of light with a dark line of dust along it.'),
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
