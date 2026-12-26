import type { Rig } from '../gear/rig';
import { SCOPES, type HeadId, type ScopeId } from '../gear/specs';
import { DEG } from '../core/noise';
import { MakeTime, SearchMoonPhase } from 'astronomy-engine';

export interface Progress { finderAligned: boolean; polarDone: boolean; logged: Set<string>; focused: boolean; lightsOut: boolean; lit: string[]; adapted: number; lookedAt: string; usedPowers: number; usedMask: boolean; /** what is worth looking at on the night you chose */ plan?: Goal[] }
export interface Goal { id: string; name: string; where: string; why: string }
export interface Step { text: string; how: string; why: string; done: boolean; /** something the laser can show you for this step */ show?: string }
export interface Lesson { id: string; title: string; blurb: string; night: string; target: string; steps: (r: Rig, p: Progress) => Step[] }

export interface Night { id: string; name: string; note: string; ms: () => number; warm: boolean }
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'; export type MoonChoice = 'none' | 'half' | 'full';
export const SEASONS: [Season, string][] = [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
export const MOONS: [MoonChoice, string, string][] = [['none', 'No Moon', 'The darkest sky. Best for galaxies and nebulae.'], ['half', 'Half Moon', 'Good for craters and planets. Faint things are harder to see.'], ['full', 'Full Moon', 'Bright enough to see the yard. Only the Moon, planets and bright stars show well.']];
const MIDDLE: Record<Season, number> = { spring: Date.UTC(2021, 3, 14, 3), summer: Date.UTC(2020, 6, 24, 3), autumn: Date.UTC(2020, 9, 22, 3), winter: Date.UTC(2024, 11, 14, 3) };
/** The real night nearest the middle of the season with that Moon. The full Moon is taken two days early, so it is already up at dusk. */
export function realNight(season: Season, moon: MoonChoice) {
  const want = { none: 0, half: 88, full: 154 }[moon], mid = MIDDLE[season]; let best = 0; for (let d = -30; d <= 30; d += 15) { const t = SearchMoonPhase(want, MakeTime(new Date(mid + d * 864e5)), 30); if (t && Math.abs(t.date.getTime() - mid) < Math.abs(best - mid)) best = t.date.getTime(); }
  const day = Math.floor((best - 12 * 36e5) / 864e5) * 864e5; return day + 26 * 36e5; // that evening in the yard
}
/** The night picked on the start screen. */
export const CHOSEN: Night = { id: 'chosen', name: 'Your night', note: 'The night you picked when you started.', ms: () => realNight('autumn', 'half'), warm: true };
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const where = (az: number, alt: number) => alt > 72 ? 'almost straight up' : `${POINTS[Math.round(az / 45) % 8]}, ${alt < 15 ? 'low' : alt < 32 ? 'a third of the way up' : alt < 52 ? 'half way up' : 'high up'}`;

export const NIGHTS: Night[] = [
  CHOSEN,
  { id: 'autumn', name: 'Moon and planets', note: '22 October 2020. The Moon, Jupiter and Saturn are close together, low in the south. Mars is in the east.', ms: () => Date.UTC(2020, 9, 23, 1, 50), warm: true },
  { id: 'winter', name: 'Jupiter and Orion', note: '8 December 2024. Jupiter is high and at its brightest. Orion is up, and the Moon is half lit.', ms: () => Date.UTC(2024, 11, 9, 4, 30), warm: false },
  { id: 'spring', name: 'Galaxies', note: '10 April 2021. No Moon, so the sky is dark. The best galaxies are high up.', ms: () => Date.UTC(2021, 3, 11, 4, 30), warm: true },
  { id: 'summer', name: 'Milky Way', note: '21 July 2020. No Moon. The brightest part of the Milky Way is in the south.', ms: () => Date.UTC(2020, 6, 22, 4, 45), warm: true },
  { id: 'tonight', name: 'Tonight', note: 'The real sky for today, seen from the yard.', ms: () => 0, warm: true },
];
const s = (done: boolean, text: string, how: string, why: string, show?: string): Step => ({ done, text, how, why, show });

/** Turn off everything that lights the pad. The step names the lights that are still on. */
export function lightsStep(p: Progress): Step {
  const l = p.lit, list = l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] ?? '';
  return s(p.lightsOut, 'Turn off the lights', l.length ? `Still on: the ${list}. The switches for the porch, string lights and living room are next to the back door. Every other room has a switch by its door. Set the shed light to red, and wear the headlamp from the hook beside it.` : 'All the lights are off.',
    'Your eyes need the dark to see faint things. Any white light makes the sky look brighter and hides them.');
}

/** Every step for getting a given setup ready, in the order a real observer does them. */
export function setupSteps(r: Rig, p: Progress, scope: ScopeId, head: HeadId | ''): Step[] {
  const S = SCOPES[scope], out: Step[] = [], base = head === '' ? 'dobBase' : head === 'heavyEq' ? 'heavyTripod' : 'tripod', eq = head === 'eq' || head === 'heavyEq', on = r.scope === scope;
  if (!head) out.push(s(r.base === base, 'Put the telescope base on the stone patio', 'Go out of the back door and across the lawn to the shed. The base is the wooden box on the left, past the crates.', 'This kind of telescope is called a Dobsonian. It sits on the ground, so it needs no tripod.'));
  else {
    out.push(s(r.base === base, `Put the ${head === 'heavyEq' ? 'heavy ' : ''}tripod on the stone patio`, 'Go out of the back door and across the lawn to the shed. The tripods are on the right as you walk in.', 'Stone is firm. On grass, the legs can sink and move the telescope.'));
    out.push(s(r.base === base && r.tiltAngle < 0.22 * DEG, 'Level the tripod', 'Look at the tripod and press E. Adjust the legs until the bubble is inside the ring.', eq ? 'It is more stable when level, and polar aligning is easier.' : 'It is more stable when level, and the telescope turns evenly.'));
    out.push(s(r.head === head, `Put the ${head === 'heavyEq' ? 'heavy ' : ''}${eq ? 'equatorial mount' : 'alt-az head'} on the tripod`, 'It is on the crates, on the left as you walk into the shed.', eq ? 'This mount can follow the stars as they move across the sky.' : 'It moves up, down, left and right. It does not follow the stars, so you have to.'));
    out.push(s(r.head === head && r.screwed === 4, 'Tighten the four hand screws', 'They are on the round plate under the mount. Look at each one and press E.', 'They hold the mount on the tripod. If they are loose, the mount moves and can fall.'));
    if (eq) { const on = r.head === head;
      out.push(s(on && r.facingNorth, 'Point the mount north', 'Look at the mount and press R to turn it. Use the compass on your watch. N is magnetic north, which is a little off here. The star is true north.', 'This gets the mount close to Polaris, the North Star. Polaris is not very bright. There is a sketch in the shed that shows how to find it.', 'Polaris'));
      out.push(s(on && r.latitudeSet, 'Tilt the mount to match your latitude', 'Look at the mount and press Z. It has a scale on its side. The latitude of this yard is written on the notes in the shed.', 'Polaris is as high above the horizon as your latitude, so this points the mount at the right height.')); }
    if (eq) out.push(s(r.head === head && r.weights.length >= (scope === 'sct14' ? 3 : scope === 'sct8' ? 2 : 1), `Put ${scope === 'sct14' ? 'all three counterweights' : scope === 'sct8' ? 'both counterweights' : 'a counterweight'} on the bar`, 'They are on the shelf under the bench in the shed. The gear notes on the shed wall say how much each telescope needs.', 'Always add the weights before the telescope. Without them, the telescope swings down and hits the tripod.'));
  }
  out.push(s(on, `Put the ${S.name} telescope on the ${head ? 'mount' : 'base'}`, scope === 'dob' ? 'It is the tall blue tube standing on the right in the shed.' : 'It is on the bench in the shed.', S.note));
  if (S.diagonal) out.push(s(on && r.diagonal, 'Put in the star diagonal', 'It is in the black case on the bench. It goes in the back of the telescope.', 'It has a mirror that turns the light 90 degrees, so you can look down instead of bending under the telescope.'));
  out.push(s(on && !!r.finder, 'Put on a finder', 'There are three in the black case. The 8x50 makes faint stars easiest to see. Its view is upside down, which is normal.', 'The telescope shows a very small piece of sky. The finder shows a bigger piece, so you can aim.'));
  const low = scope === 'sct14' ? '40' : '32';
  out.push(s(on && !!r.eyepiece, 'Put in a low-power eyepiece', `Use the ${low} mm. The bigger the number, the lower the magnification.`, 'Low power shows more sky at once, so it is easier to find things.'));
  if (eq) out.push(s(on && r.balanced, 'Balance the mount', 'Look at the counterweights and press E to unlock the mount. Press W and S to choose a weight or the telescope, and A and D to slide it. When it stays level by itself, press E to lock the mount.', 'The motor is small. If one side is heavier, it struggles and the view jumps.'));
  out.push(s(on && !r.capOn, 'Take off the dust cap', 'Look at the front of the telescope and press E.', 'With the cap on, you see nothing. In real life, never point a telescope at the Sun. It can blind you.'));
  if (eq) out.push(s(p.polarDone && r.polarError() < 0.25 * DEG, 'Polar align the mount', 'Look at the mount and press E to look through its polar scope. Polaris is the brightest star in there. Use W A S D to put it in the small circle.', 'The polar scope is a tiny telescope inside the mount, so the dust cap does not matter. The sky turns around a point very close to Polaris. When the mount points there, it can follow the stars.', 'Polaris'));
  out.push(s(p.finderAligned, 'Line up the finder', 'A new finder never points exactly where the telescope does. Put something bright in the middle of the eyepiece. Then press F for the finder, hold Shift, and use W A S D to centre the same thing. The red light on the radio mast in the south works well, because it does not move.', 'Until you do this, what you centre in the finder will not be in the eyepiece.'));
  if (on && Math.hypot(r.mirrors.x, r.mirrors.y) > 0.12) out.push(s(false, 'Line up the mirrors', 'A knock moved them. Point at a bright star and scroll until it is a blurred disc. Hold R and use W A S D until the dark hole is in the middle.', 'When the mirrors are out of line, stars grow tails and planets look soft.'));
  return out;
}
const seen = (p: Progress, id: string, text: string, how: string, why: string) => s(p.logged.has(id), text, how, why);

export const LESSONS: Lesson[] = [
  { id: 'first', title: 'Your first night', blurb: 'Set up a simple telescope and look at the Moon.', night: 'chosen', target: 'Moon', steps: (r, p) => [...setupSteps(r, p, 'dob', ''), lightsStep(p),
    ...(p.plan ? p.plan.slice(0, 1).map((t) => seen(p, t.id, `Look at ${t.name}`, `${t.where} Look at the telescope and press E to hold it. Look at ${t.name} and press E to let go. Centre it in the finder, then go to the eyepiece and scroll to focus.`, t.why)) : [seen(p, 'Moon', 'Look at the Moon', 'Look at the telescope and press E to hold it. Look at the Moon and press E to let go. Centre it in the finder, then go to the eyepiece and scroll to focus.', 'Craters are easiest to see along the line between the light and dark sides, where the shadows are longest.')]),
    s(p.usedPowers > 1, 'Change to a stronger eyepiece', 'Take the eyepiece out and put it back in the case. Bring the 13 mm and put it in. Then focus again.', 'Magnification is the telescope’s focal length divided by the eyepiece’s. 1200 mm ÷ 13 mm is about 92x.'),
    ...(p.plan ? p.plan.slice(1).map((t) => seen(p, t.id, `Look at ${t.name}`, t.where, t.why)) : [seen(p, 'Jupiter', 'Look at Jupiter', 'It is the brightest dot near the Moon, just to its right.', 'The small dots in a line beside it are its moons. Galileo first saw them in 1610.')])] },
  { id: 'tripod', title: 'Small telescope on a tripod', blurb: 'Put a refractor together, line up the finder and look at Saturn.', night: 'autumn', target: 'Saturn', steps: (r, p) => [...setupSteps(r, p, 'refractor', 'altaz'), lightsStep(p),
    seen(p, 'Saturn', 'Look at Saturn', 'It is the yellowish dot just above the Moon. Press T for a laser that points at it. Find it with the 32 mm, then change to the 9 mm to see the rings.', 'Saturn slowly moves out of view because the Earth is turning. Keep nudging the telescope to follow it.'),
    seen(p, 'Albireo', 'Look at Albireo', 'It is high in the south-west. Choose it in this guide, then press T for the laser.', 'It looks like one star, but a telescope shows two: one gold and one blue.')] },
  { id: 'north', title: 'A mount that follows the stars', blurb: 'Balance and polar align an equatorial mount, so Saturn stays in view.', night: 'autumn', target: 'Saturn', steps: (r, p) => [...setupSteps(r, p, 'sct8', 'eq'), lightsStep(p),
    s(p.usedMask, 'Focus with the Bahtinov mask', 'It is the slotted disc on the shed bench. Put it on the front of the telescope and point at a bright star. Scroll until the middle line goes through the centre of the X. Then take the mask off.', 'It is hard to judge focus by eye. The mask makes it easy to see.'),
    s(r.controller, 'Plug in the hand controller', 'It is on the shelf by the shed light switch. Hold it, look at the mount and press E.', 'The mount has motors inside. The controller tells them where to point.'),
    seen(p, 'Saturn', 'Look at Saturn', 'Press G to use the hand controller. Choose a bright star, centre it in the eyepiece, and press G again. Now the controller can find Saturn for you.', 'The controller works out where everything is from that one star. Saturn stays in view, because the mount turns at the same speed as the Earth, in the opposite direction.')] },
  { id: 'faint', title: 'Clusters and nebulae', blurb: 'Turn off the lights, let your eyes adjust and look for faint things.', night: 'summer', target: 'M13', steps: (r, p) => [lightsStep(p),
    s(p.lightsOut && p.adapted > 0.85, 'Wait for your eyes to adjust', 'Stay in the dark for about a minute. In real life it takes 20 to 30 minutes.', 'You will see more and more stars, and then the Milky Way.'), ...setupSteps(r, p, 'dob', ''),
    seen(p, 'M13', 'Look at M13', 'It is almost overhead. Choose it in this guide and press T for the laser. Use the 13 mm eyepiece.', 'It is a ball of several hundred thousand stars, about 22,000 light years away.'),
    seen(p, 'M27', 'Look at M27', 'It is high in the east. Look at it with and without the nebula filter. To fit the filter, hold it and the eyepiece, then press R.', 'The filter does not make the nebula brighter. It makes the sky behind it darker.'), seen(p, 'M8', 'Look at M8', 'It is low in the south. Use your lowest power, because it is big.', 'It is a cloud of gas where new stars are forming.')] },
  { id: 'free', title: 'Free play', blurb: 'Use any gear, on any night.', night: 'chosen', target: '', steps: (r, p) => (r.scope || r.head || r.base ? setupSteps(r, p, r.scope || (r.base === 'dobBase' ? 'dob' : r.head === 'heavyEq' || r.base === 'heavyTripod' ? 'sct14' : 'sct8'), r.base === 'dobBase' ? '' : r.head || (r.base === 'heavyTripod' ? 'heavyEq' : 'eq')).concat(lightsStep(p)) : []) },
];
