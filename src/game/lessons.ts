import type { Rig } from '../gear/rig';
import { SCOPES, type HeadId, type ScopeId } from '../gear/specs';
import { DEG } from '../core/noise';

export interface Progress { finderAligned: boolean; polarDone: boolean; logged: Set<string>; focused: boolean; lightsOut: boolean; lit: string[]; adapted: number; lookedAt: string; usedPowers: number; usedMask: boolean }
export interface Step { text: string; how: string; why: string; done: boolean }
export interface Lesson { id: string; title: string; blurb: string; night: string; target: string; steps: (r: Rig, p: Progress) => Step[] }

export const NIGHTS: { id: string; name: string; note: string; ms: () => number; warm: boolean }[] = [
  { id: 'autumn', name: 'Everything at once', note: '22 October 2020. The Moon, Jupiter and Saturn sit together in the south-west, with Mars bright in the east.', ms: () => Date.UTC(2020, 9, 23, 1, 50), warm: true },
  { id: 'winter', name: 'Winter giants', note: '8 December 2024. Orion is up, Jupiter is at its best and the Moon is at first quarter.', ms: () => Date.UTC(2024, 11, 9, 4, 30), warm: false },
  { id: 'spring', name: 'Galaxy season', note: '10 April 2021. There is no Moon, and the spring galaxies ride high.', ms: () => Date.UTC(2021, 3, 11, 4, 30), warm: true },
  { id: 'summer', name: 'Summer Milky Way', note: '21 July 2020. There is no Moon, and the core of the galaxy stands over the back fence.', ms: () => Date.UTC(2020, 6, 22, 4, 45), warm: true },
  { id: 'tonight', name: 'Tonight', note: 'The real sky, right now, from 40° north.', ms: () => 0, warm: true },
];
const s = (done: boolean, text: string, how: string, why: string): Step => ({ done, text, how, why });

/** Kill every light that reaches the pad. The step names the ones you have missed. */
export function lightsStep(p: Progress): Step {
  const l = p.lit, list = l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] ?? '';
  return s(p.lightsOut, 'Turn out the lights', l.length ? `Still on: the ${list}. The porch, string light and living room switches are beside the back door, and every room has its own by its door. The shed has a red setting for finding your gear.` : 'Every light that matters is off.',
    'Light in your eyes keeps them from adapting, and light in the air washes out everything faint. One porch lamp can hide a whole galaxy.');
}

/** Every step for getting a given setup ready, in the order a real observer does them. */
export function setupSteps(r: Rig, p: Progress, scope: ScopeId, head: HeadId | ''): Step[] {
  const S = SCOPES[scope], out: Step[] = [], base = head === '' ? 'dobBase' : head === 'heavyEq' ? 'heavyTripod' : 'tripod', eq = head === 'eq' || head === 'heavyEq', on = r.scope === scope;
  if (!head) out.push(s(r.base === base, 'Carry the Dobsonian base to the paved pad', 'The shed is across the lawn from the back door. The base is the wooden box at the end of the row of crates.', 'It sits straight on the ground. No tripod and nothing to level.'));
  else {
    out.push(s(r.base === base, `Stand the ${head === 'heavyEq' ? 'heavy ' : ''}tripod on the paved pad`, 'Your gear is in the shed, across the lawn from the back door. The tripods stand on the right as you walk in.', 'Paving will not sink during the night. Grass will.'));
    out.push(s(r.base === base && r.tiltAngle < 0.22 * DEG, 'Level the tripod', 'Look at the tripod and press E. Trim the legs until the bubble sits in the inner ring.', 'A level base makes everything after this predictable.'));
    out.push(s(r.head === head, `Fit the ${eq ? 'equatorial mount' : 'alt-az head'}`, 'The mounts are on the wooden crates, on the left as you walk into the shed.', eq ? 'One of its axes will point at the north celestial pole, so a single motor can follow the sky.' : 'It simply turns and tips. Easy to point, but it will not follow the sky.'));
    if (eq) out.push(s(r.head === head && r.weights.length > 0, 'Slide a counterweight onto the bar', 'The weights are on the shelf under the bench in the shed.', 'Weights go on before the telescope. Otherwise the heavy side drops, and it takes the telescope with it.'));
  }
  out.push(s(on, `Mount the ${S.name}`, 'It is on the shed bench. Carry it out and aim at the mount.', S.note));
  if (S.diagonal) out.push(s(on && r.diagonal, 'Fit the star diagonal', 'It is in the hard case. It goes in the back of the tube.', 'It turns the light through a right angle, so you look down instead of craning your neck.'));
  out.push(s(on && !!r.finder, 'Fit a finder', 'There are three in the hard case. The 8x50 shows the most.', 'The telescope sees a tiny patch of sky. The finder shows you which patch.'));
  out.push(s(on && !!r.eyepiece, 'Fit a low-power eyepiece', 'Start with the 32 mm. A bigger number means less magnification.', 'Low power gives the widest, brightest view. Always find things with it first.'));
  if (eq) out.push(s(on && r.balanced, 'Balance the mount', 'Look at the counterweights and press E. Slide the weights and the tube until both rest level.', 'The motors are small. Balanced, they only have to steer.'));
  out.push(s(on && !r.capOn, 'Take the dust cap off', 'Look at the front of the tube and press E.', 'Everybody forgets this once.'));
  if (eq) out.push(s(p.polarDone && r.polarError() < 0.25 * DEG, 'Polar align', 'Look at the mount and press E. Turn the bolts until Polaris sits in the small circle.', 'The sky turns around a point close to Polaris. Aim the mount at that point and it can cancel the turning.'));
  out.push(s(p.finderAligned, 'Line up the finder', 'Centre something bright in the eyepiece, then look in the finder and hold Shift with W A S D to bring the marks onto the same thing. The red light on the radio mast to the south never moves.', 'If the two disagree, you will aim perfectly and see nothing.'));
  return out;
}
const seen = (p: Progress, id: string, text: string, how: string, why: string) => s(p.logged.has(id), text, how, why);

export const LESSONS: Lesson[] = [
  { id: 'first', title: 'First light', blurb: 'A Dobsonian and the Moon. Point, focus, change power.', night: 'autumn', target: 'Moon', steps: (r, p) => [...setupSteps(r, p, 'dob', ''), lightsStep(p),
    seen(p, 'Moon', 'Find the Moon and focus on it', 'Look at the tube, press E, then look at the Moon and let go. Fine-tune in the finder, then go to the eyepiece and scroll to focus.', 'The line between light and dark is where shadows are longest, so that is where the craters stand out.'),
    s(p.usedPowers > 1, 'Try a stronger eyepiece', 'Take the eyepiece out, put it back in its slot in the case, and bring the 13 mm over. Then focus again.', 'Magnification is the telescope’s focal length divided by the eyepiece’s.'),
    seen(p, 'Jupiter', 'Now find Jupiter, just right of the Moon', 'Look for the brightest “star” near the Moon.', 'Those dots in a line are its moons. Galileo saw them move from night to night.')] },
  { id: 'tripod', title: 'Tripod night', blurb: 'A small refractor. Assembly, finder alignment, and why things drift.', night: 'autumn', target: 'Saturn', steps: (r, p) => [...setupSteps(r, p, 'refractor', 'altaz'), lightsStep(p),
    seen(p, 'Saturn', 'Find Saturn', 'It is the steady yellowish light just above the Moon. Turn on the laser with T if you are unsure.', 'At 30x it already looks oval. Fit a shorter eyepiece and the rings open up.'),
    seen(p, 'Albireo', 'Find Albireo, high in the west', 'Pick it in the notebook and follow the laser.', 'Small refractors are at their best on double stars: pinpoint, and full of colour.')] },
  { id: 'north', title: 'Finding north', blurb: 'An equatorial mount, from bare tripod to Saturn sitting still.', night: 'autumn', target: 'Saturn', steps: (r, p) => [...setupSteps(r, p, 'sct8', 'eq'), lightsStep(p),
    s(p.usedMask, 'Focus with the Bahtinov mask', 'Clip the slotted disc over the front of the tube and point at a bright star. Scroll until the middle spike splits the X, then take the mask off.', 'Your eye forgives a soft focus. The spikes do not.'),
    seen(p, 'Saturn', 'Put Saturn in the eyepiece and let go', 'Pick Saturn in the notebook, then press G to send the mount there.', 'It stays put. That is the mount turning once a day, exactly against the Earth.')] },
  { id: 'faint', title: 'Faint things', blurb: 'Lights out. Dark adaptation, big glass and filters.', night: 'summer', target: 'M27', steps: (r, p) => [
lightsStep(p),
    s(p.lightsOut && p.adapted > 0.85, 'Wait for your eyes to adapt', 'Half a minute here. In real life, half an hour.', 'Watch the Milky Way come up out of nothing.'), ...setupSteps(r, p, 'dob', ''),
    seen(p, 'M13', 'Find M13, the Hercules Cluster', 'Pick it in the notebook and follow the laser. Then go to about 100x.', 'A few hundred thousand stars, 22,000 light years away.'),
    seen(p, 'M27', 'Find M27, the Dumbbell', 'The nebula filter in the case screws into the eyepiece. Try the view with and without it.', 'The filter cannot make a nebula brighter. It makes the sky behind it darker.'), seen(p, 'M8', 'Find M8, the Lagoon, low in the south', 'Lowest power. It is big.', 'A cloud where stars are being born, easy to see from a dark yard.')] },
  { id: 'free', title: 'Free night', blurb: 'Any gear, any night, no instructions.', night: 'autumn', target: '', steps: (r, p) => (r.scope || r.head || r.base ? setupSteps(r, p, r.scope || (r.base === 'dobBase' ? 'dob' : r.head === 'heavyEq' || r.base === 'heavyTripod' ? 'sct14' : 'sct8'), r.base === 'dobBase' ? '' : r.head || (r.base === 'heavyTripod' ? 'heavyEq' : 'eq')).concat(lightsStep(p)) : []) },
];
