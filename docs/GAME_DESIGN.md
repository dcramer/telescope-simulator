# Telescope Simulator: game design

A first-person web game about one backyard, one clear night and a table full of telescope parts.
You carry the parts out, bolt them together, line the mount up with the sky, and then look.

## What it should feel like

Think of the Steam "simulator" shelf: ordinary work, taken seriously enough to be satisfying and lightly enough to be funny.

1. **Real steps, friendly hands.** Every step is one a real observer does, in the real order. Each takes seconds, not the real twenty minutes.
2. **The sky is honest.** Stars, planets, Moon phase and Jupiter's moons sit where they really were at that date and time. Views are the size and brightness that telescope would give.
3. **Mistakes are physical.** Nothing says "wrong". Skip the counterweight and the tube flops over. Rush the polar alignment and Saturn drifts out of view.
4. **It teaches.** Someone who has never touched a telescope should finish able to set one up in real life.

## The loop

Choose gear → carry and assemble → set up (level, balance, align) → pick a target → find it → focus → log it → try other gear or another night.

The logbook is the long game: 31 things to see, some of which need a bigger scope, a darker yard or another season.

## Gear

Gear is modelled on the telescopes people actually buy, under invented brand names so no licence is needed.

| Telescope | Modelled on | Aperture / focal length | Why pick it |
|---|---|---|---|
| Larkspur 80 | 80 mm ED refractors | 80 / 600 mm | Crisp, light, wide fields |
| Heron 150 | 150 mm f/5 Newtonians | 150 / 750 mm | Bright and wide, eyepiece on the side |
| Burrow 127 | 127 mm Maksutovs | 127 / 1500 mm | Small tube, high power: Moon and planets |
| Meridian 8 | 8" Schmidt-Cassegrains | 203 / 2032 mm | The all-rounder |
| Big Tub 8 | 8" Dobsonians | 203 / 1200 mm | Most light for the money, simplest to use |

| Mount | Behaviour | Teaches |
|---|---|---|
| Alt-az head | Up, down, left, right. Nothing follows the sky | Pointing |
| German equatorial | Counterweights, polar alignment, motor tracking, GoTo | How the sky turns |
| Dobsonian base | Sits on the ground, pushed by hand. Only fits the Big Tub | Simplicity |

**Eyepieces:** 32 mm Plössl (50°), 20 mm (68°), 13 mm (82°), 9 mm (60°), 6 mm (82°), and a 2x Barlow.
**Finders:** red dot, bullseye (rings of 0.5°, 2° and 4°), and an 8x50 finder scope.
**Filters:** Moon filter and nebula filter.

Magnification, field of view and brightness all come from the real formulas, so swapping parts teaches optics by itself.

## Setting up

| Step | What you do | If you skip it |
|---|---|---|
| Tripod | Carry it to the pad | – |
| Level | Trim the legs until the bubble centres | Polar alignment is harder |
| Head, bar, weights | Attach in order | Tube on first: it flops over |
| Tube, finder, diagonal, eyepiece | Click into place | No view, or nothing to aim with |
| Balance | Slide the weight until the arm rests level | Motor strains and tracks badly |
| Caps off | Remove the dust cap | A perfectly black view. Everyone does it once |
| Polar align | Put Polaris on its mark in the polar scope | Targets drift |
| Align finder | Match finder and eyepiece on one object | You aim well and see nothing |

The alt-az skips the weights, balance and polar steps. The Dobsonian is a base, a tube, a finder and an eyepiece.

## Learning

**Lessons**, playable in order or not:

1. **First light.** Dobsonian and the Moon. Point, focus, change power.
2. **Tripod night.** Refractor on the alt-az. Assembly, diagonal, finder alignment, and why things drift.
3. **Finding north.** Equatorial mount from bare tripod to Saturn sitting still.
4. **Faint things.** Dark adaptation, aperture and filters. Lights out.
5. **Free night.** Any gear, any date, no instructions.

A coach card always shows one next action, plus one line on *why*. It never blocks you.

**Help level:** *Guided* marks targets and part sockets. *Hobbyist* leaves only the checklist. *Purist* has no markers and no GoTo.

## Looking

- The eyepiece view is a circle in the dark, sized to that eyepiece's real apparent field.
- Views are flipped the way each design flips them: mirrored through a diagonal, upside down in a Newtonian.
- Focus makes rings out of stars. Air turbulence makes the planets shimmer.
- Nebulae are grey smudges, as they are to the eye. Lean in to look harder.
- Eyes adapt over about half a minute. Porch lights and white torches undo it; red light does not.

## Comedy, in small doses

The flop, the dust cap, and a neighbour whose motion-sensor floodlight has terrible timing.

## Look and sound

Every object in the yard is built and textured in code. The sky uses real survey data: 119,625 catalogued stars, NASA's Milky Way map and NASA lunar terrain. Night is readable but dark, lit by a real Moon, warm windows and string lights you can turn off. Sound is generated: wind, crickets, clunks and motor whine.

## Scope

**First version:** everything above, one yard, five nights plus tonight's real sky.
**Later:** astrophotography (camera, guiding, stacking), money and a gear shop, collimation, dew and cloud, more sites, southern sky, touch controls.

## Technical

Three.js and TypeScript in the browser, WebGL 2, no server. Quality scales itself to hold a smooth frame rate. Progress is saved in the browser.
