import atlas from '../data/atlas.json';
import type { Target } from './catalog';
import { SYSTEMS, ORBITS, relative } from './pairs';

function object(id: keyof typeof atlas, power: string, see: string, name?: string): Target {
  const { ra, dec, kind, mag, size } = atlas[id];
  const sub = id.replace(/^NGC/, 'NGC ').replace(/^IC/, 'IC ');
  const filter = (kind === 'nebula' && id !== 'M78' && id !== 'IC434') || kind === 'planetary' ? 'uhc' : undefined;
  return { id, sub, name: name ?? sub, ra, dec, kind: kind as Target['kind'], mag, size, see, power, filter };
}

function pair(id: string, name: string, sub: string, power: string, see: string): Target {
  const [ra, dec, stars] = SYSTEMS[id];
  const mag = -2.5 * Math.log10(stars.reduce((sum, s) => sum + 10 ** (-.4 * s[2]), 0));
  const separation = id in ORBITS ? Math.hypot(...relative(id as keyof typeof ORBITS, 2000))
    : Math.max(...stars.map(([east,north]) => Math.hypot(east,north)));
  return { id, name, sub, ra, dec, kind: 'double', mag, size: separation / 60, power, see };
}

export const GUIDE: Target[] = [
  object('M2', '100x to 180x', 'A round glow with a dense middle. Look for stars around the edge in the 8-inch.'),
  object('M3', '100x to 180x', 'A bright ball in the 80 mm. The 8-inch starts to show curved rows of stars.'),
  object('M4', '60x to 120x', 'Look low in the south for a loose patch with a straight row of stars across it.'),
  object('M10', '90x to 150x', 'A bright centre with a grainy edge. The 150 mm starts to separate stars.'),
  object('M12', '80x to 140x', 'More spread out than M10. Look for gaps between short rows of stars.'),
  object('M71', '70x to 130x', 'A faint triangle of stars among many others. The 8-inch shows the shape best.'),
  object('M79', '100x to 160x', 'A small glow low in the south. Even the 8-inch may show few stars.'),
  object('M92', '110x to 180x', 'A very bright centre. The larger scopes show stars much closer to it.'),

  object('M6', '30x to 60x', 'Two groups of stars low in the south. Look for one orange star.', 'The Butterfly Cluster'),
  object('M7', '15x to 35x', 'A wide group of bright stars just above the southern trees. Use the 80 mm.', 'Ptolemy’s Cluster'),
  object('M23', '35x to 70x', 'Look for curved rows of stars of much the same brightness.'),
  object('M24', '15x to 30x', 'A rich stretch of the Milky Way. Sweep across it with the 80 mm.', 'Small Sagittarius Star Cloud'),
  object('M25', '30x to 60x', 'A few bright stars stand out from two loose groups of fainter ones.'),
  object('M34', '30x to 60x', 'A loose group with several close pairs near the middle.'),
  object('M36', '45x to 90x', 'A small knot of bright stars. Look for a close pair near the centre.'),
  object('M37', '60x to 100x', 'A faint haze in the 80 mm. The 150 mm shows many small stars around an orange one.'),
  object('M38', '40x to 80x', 'The brighter stars form a rough cross with gaps between the arms.'),
  object('M39', '20x to 45x', 'A wide triangle of bright stars. Leave space around it to see its shape.'),
  object('M41', '25x to 60x', 'A broad group below Sirius. Look for an orange star near the middle.'),
  object('M46', '60x to 100x', 'Many faint stars. The 8-inch also shows a little grey ring north of centre.'),
  object('NGC2438', '110x to 180x', 'Look among the stars of M46 for a faint disc with a darker middle.'),
  object('M47', '25x to 60x', 'Brighter and looser than nearby M46. Look for a close pair in the middle.'),
  object('M48', '20x to 50x', 'A broad scattered group with a denser line of stars through it.'),
  object('M50', '40x to 80x', 'Look for an orange star just south of the main group.'),
  object('M52', '60x to 100x', 'A single bright star at the edge of a patch of much fainter stars.'),
  object('M67', '50x to 100x', 'A few bright stars over a misty patch. The 150 mm shows more of the faint ones.'),
  object('M93', '50x to 90x', 'A small wedge of stars low in the south. Look for a pair at the tip.'),
  object('M103', '60x to 100x', 'A small triangle with a reddish star inside.'),
  object('NGC457', '40x to 80x', 'Two bright stars at one end and two rows of fainter stars across the middle.', 'The Owl Cluster'),
  object('NGC7789', '60x to 100x', 'A dim round patch. In the 8-inch look for dark gaps between arcs of stars.', 'Caroline’s Rose'),
  object('NGC2169', '60x to 100x', 'Two small groups of stars form the digits 3 and 7. The view may be reversed.', 'The 37 Cluster'),

  object('M16', '40x to 80x', 'The star cluster is easy. Look for very faint haze behind it on a dark night.', 'The Eagle Nebula'),
  object('M20', '50x to 90x', 'A little haze around a star. Try the 8-inch for the dark lanes that divide it.', 'The Trifid Nebula'),
  object('M43', '60x to 120x', 'A small glow around one star, across a dark gap from the Orion Nebula.'),
  object('M78', '60x to 100x', 'Two stars in a faint fan of light. Leave the nebula filter off.'),
  object('NGC2024', '50x to 90x', 'Move bright Alnitak out of view. Try the 8-inch for a dark lane in faint haze.', 'The Flame Nebula'),
  object('IC434', '60x to 100x', 'Often invisible even in the 14-inch. On the darkest nights look for a notch in a dim strip.', 'The Horsehead region'),
  object('NGC7000', '15x to 30x', 'Use the 80 mm and a filter. Look for a faint bright edge around a dark bay.', 'North America Nebula'),
  object('NGC6960', '25x to 60x', 'Follow a thin wisp of light past the bright star 52 Cygni. Use a filter.', 'Western Veil'),
  object('NGC6992', '30x to 70x', 'An uneven arc of light. A filter and the 8-inch may show separate strands.', 'Eastern Veil'),
  object('NGC2237', '20x to 45x', 'The stars in the middle are easy. With a filter look for parts of a wide faint ring.', 'The Rosette Nebula'),
  object('NGC7293', '40x to 80x', 'A large, very faint disc. The 8-inch may show the darker centre.', 'The Helix Nebula'),
  object('M76', '90x to 150x', 'A small grey bar. The 8-inch shows that both ends are brighter.', 'The Little Dumbbell'),
  object('M97', '80x to 140x', 'A soft grey disc. The two darker spots take a dark night and a large scope.', 'The Owl Nebula'),
  object('NGC6543', '150x to 250x', 'A tiny bright oval. It can look blue-green in a larger scope.', 'The Cat’s Eye'),
  object('NGC2392', '130x to 220x', 'A star inside a small disc. Look for a second, softer rim in the 8-inch.', 'The Clown Face Nebula'),
  object('NGC7009', '150x to 250x', 'A bright little oval. The short extensions at either end are hard even in the 14-inch.', 'The Saturn Nebula'),

  object('M63', '70x to 120x', 'A bright centre in an oval glow. Look for uneven patches in the 14-inch.', 'The Sunflower Galaxy'),
  object('M64', '90x to 150x', 'Look for a dark curve next to the bright centre in the 8-inch.', 'The Black Eye Galaxy'),
  object('M65', '40x to 80x', 'A slim oval beside the wider M66. Use low power to fit both.'),
  object('M66', '40x to 80x', 'The brightest of the Leo Triplet. The 8-inch shows one side more clearly.'),
  object('NGC3628', '50x to 90x', 'A faint streak north of M65 and M66. Try the 14-inch for the dark line along it.'),
  object('M74', '40x to 80x', 'Very faint. Look slightly to one side for a round patch with a brighter middle.'),
  object('M77', '90x to 150x', 'A nearly starlike centre with a much fainter round glow.'),
  object('M94', '80x to 140x', 'A compact bright patch. The outer part fades quickly into the sky.'),
  object('M101', '35x to 70x', 'A wide, dim glow. On a dark night try the 14-inch for patches along the arms.', 'The Pinwheel Galaxy'),
  object('M106', '60x to 100x', 'An oval with a long bright middle. Look for a bend at each end in the 14-inch.'),
  object('M108', '70x to 120x', 'A narrow, uneven streak near the Owl Nebula. Try the 8-inch.'),
  object('M109', '70x to 120x', 'A small hazy oval. Keep the bright star Phecda outside the view.'),
  object('NGC891', '60x to 100x', 'Very faint and thin. Look for a dark line down the middle with the 14-inch.'),
  object('NGC253', '40x to 80x', 'A long bright streak low in the south. The 8-inch may show darker patches.', 'The Sculptor Galaxy'),
  object('NGC4565', '80x to 140x', 'A thin line of light with a bright bulge. The 8-inch may show a dark line across it.', 'The Needle Galaxy'),
  object('M84', '50x to 90x', 'The smaller, rounder of two bright patches at the start of Markarian’s Chain.'),
  object('M86', '50x to 90x', 'A broad oval next to M84. Look east for two smaller galaxies.'),
  object('M87', '70x to 120x', 'A round patch with a steady rise in brightness towards the middle.'),
  object('NGC4388', '80x to 130x', 'A faint streak just south of M84 and M86. Try the 8-inch.'),
  object('NGC4435', '90x to 140x', 'The smaller of the Eyes. Look for a tiny bright centre in the 8-inch.'),
  object('NGC4438', '90x to 140x', 'The larger of the Eyes. A faint oval close to NGC 4435.'),
  object('NGC4473', '80x to 120x', 'A small, narrow patch in the curved row of galaxies beyond M86.'),
  object('NGC4477', '80x to 120x', 'A dim round patch north of NGC 4473. Look for the brighter middle.'),

  pair('Castor', 'Castor', 'Alpha Geminorum', '180x to 300x', 'Look for a gap between two white stars. One is a little brighter.'),
  pair('Rigel', 'Rigel', 'Beta Orionis', '150x to 250x', 'Look for a much fainter point just outside the glare of the bright one.'),
  pair('Izar', 'Izar', 'Epsilon Boötis', '200x to 350x', 'In the larger scopes look for a tiny blue-white point beside the orange star.'),
  pair('Porrima', 'Porrima', 'Gamma Virginis', '200x to 350x', 'Two nearly equal white stars. In the 80 mm they may look like one oval.'),
  pair('Cyg61', '61 Cygni', 'The Flying Star', '40x to 80x', 'Two orange stars with a clear gap, one slightly dimmer.'),
  pair('CorCaroli', 'Cor Caroli', 'Alpha Canum Venaticorum', '50x to 100x', 'A bright white star and a much fainter companion.'),
  pair('Achird', 'Achird', 'Eta Cassiopeiae', '60x to 110x', 'A yellow star with a much dimmer orange companion.'),
  pair('SigmaOri', 'Sigma Orionis', 'Sigma Orionis', '80x to 140x', 'Three stars in a bent line. Look for a much fainter fourth close to the brightest.'),
  pair('Trapezium', 'The Trapezium', 'Theta 1 Orionis', '120x to 220x', 'Four close stars in Orion. On a steady night try the 8-inch for two very faint ones.'),
  { id: 'MuCep', name: 'Mu Cephei', sub: 'The Garnet Star', kind: 'star', ra: 325.8769, dec: 58.780045, mag: 4.23, size: 0, power: '30x to 60x', see: 'A bright orange-red star. Compare its colour with the stars around it.' },
  { id: 'LaSuperba', name: 'La Superba', sub: 'Y Canum Venaticorum', kind: 'star', ra: 191.28262, dec: 45.440258, mag: 5.42, size: 0, power: '40x to 80x', see: 'A deep orange point. Its colour is easier to see at low power.' },
  { id: 'RLep', name: 'R Leporis', sub: 'Hind’s Crimson Star', kind: 'star', ra: 74.90145, dec: -14.806254, mag: 8.08, size: 0, power: '50x to 100x', see: 'A faint red star. Try the 150 mm or larger to see its colour.' },
];
