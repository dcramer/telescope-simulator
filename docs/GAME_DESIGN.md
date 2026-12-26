# Telescope Simulator: game design

A first-person web game about one small house, its backyard, one clear night and a shed full of telescope parts.
You carry the parts out, bolt them together, line the mount up with the sky, and then look.

## What it should feel like

Think of the Steam "simulator" shelf: ordinary work, taken seriously enough to be satisfying and lightly enough to be funny.

1. **Real steps, friendly hands.** Every step is one a real observer does, in the real order. Each takes seconds, not the real twenty minutes.
2. **The sky is honest.** Stars, planets, Moon phase and Jupiter's moons sit where they really were at that date and time. Views are the size and brightness that telescope would give.
3. **Mistakes are physical.** Nothing says "wrong". Skip the counterweight and the tube flops over. Rush the polar alignment and Saturn drifts out of view.
4. **It teaches.** Someone who has never touched a telescope should finish able to set one up in real life.

## The loop

Lights out → choose gear → carry and assemble → set up (level, balance, align) → pick a target → find it → focus → log it → try other gear or another night.

The logbook is the long game: 32 things to see, some of which need a bigger scope, a darker yard or another season.

## Gear

Gear is modelled on the telescopes people actually buy, under invented brand names so no licence is needed.

| Telescope | Modelled on | Aperture / focal length | Why pick it |
|---|---|---|---|
| Larkspur 80 | 80 mm ED refractors | 80 / 600 mm | Crisp, light, wide fields |
| Heron 150 | 150 mm f/5 Newtonians | 150 / 750 mm | Bright and wide, eyepiece on the side |
| Burrow 127 | 127 mm Maksutovs | 127 / 1500 mm | Small tube, high power: Moon and planets |
| Meridian 8 | 8" Schmidt-Cassegrains | 203 / 2032 mm | The all-rounder |
| Meridian 14 | 14" Schmidt-Cassegrains | 356 / 3910 mm | Three times the light of the 8". Huge, heavy, narrow view |
| Big Tub 8 | 8" Dobsonians | 203 / 1200 mm | Most light for the money, simplest to use |

| Mount | Behaviour | Teaches |
|---|---|---|
| Alt-az head | Up, down, left, right. Nothing follows the sky | Pointing |
| German equatorial | Counterweights, polar alignment, motor tracking, GoTo. Carries up to 14 kg | How the sky turns |
| Heavy equatorial | The same job at twice the size, with three big weights. The only mount that holds the Meridian 14 | Payload: why big tubes need big mounts |
| Dobsonian base | Sits on the ground, pushed by hand. Only fits the Big Tub | Simplicity |

**8" or 14"?** Same design, so the only thing that changes is size. The 14" shows stars about 1.2 magnitudes fainter,
splits globular clusters to the core and shows finer detail on planets when the air is steady. In return it is heavy, needs the
heavy mount, and sees a much smaller patch of sky, so aiming and polar alignment have to be better. The game lets you
swap between them on the same target and compare.

**Eyepieces:** 40 mm (68°), 32 mm Plössl (50°), 20 mm (68°), 13 mm (82°), 9 mm (60°), 6 mm (82°), and a 2x Barlow.
The 40 mm has a 2-inch barrel, so it does not fit the Burrow 127 or the Barlow.
**Finders:** red dot, bullseye (rings of 0.5°, 2° and 4°), and an 8x50 finder scope. Scroll to make the red marks brighter or dimmer.
**Filters:** Moon filter and nebula filter. They screw into the bottom of an eyepiece while you hold both, and stay on when you swap it.
**Focus aid:** a Bahtinov mask for every tube.

Magnification, field of view and brightness all come from the real formulas, so swapping parts teaches optics by itself.

### Handling gear

Everything is carried by hand, and your arms are always in view. Big tubes, mounts and tripods take both arms. Small things take one
hand each. Your fingers open as you reach and close around the part as you lift it. **Q** puts something down where you stand, and you can pick it up again. There are no quick swaps.

- **The shed:** all the gear lives in a walk-in shed beside the pad. Tubes and the parts case are on the bench, weights under it,
  mounts on crates, tripods on the floor.
- **The shed light:** off, red or white. Red strips light the whole room without touching your night vision. White is easier to
  work in, but step back outside and you are half blind for about a minute.
- **The case:** eyepieces, Barlow, filters, diagonal and finders share one hard case with a foam cutout for each piece.
- **Changing an eyepiece:** take the old one out, walk it back to the case, press it into its own cutout, pick up the next one,
  carry it over, fit it, refocus.
- **Tools:** a headlamp, a red flashlight, a compass and the hand controller, all by the shed light switch. You plug the controller into an equatorial mount.
  The laser pointer is always in your pocket.
- **Gear notes:** a whiteboard with what each telescope weighs, what it goes on, which weights it needs, and the latitude of the yard.
- **The Polaris sketch:** drawn from the real star positions, with Polaris circled and the pointer stars marked.
- **Taking things apart:** in reverse order. Eyepiece, diagonal and finder come off before the tube does.

## The house and its lights

You start indoors, in a small house you can walk all the way through: living room, kitchen, bedroom, bathroom and den. Every
light has a real switch that you walk up to and press.

| Light | Switch | How much it hurts the view |
|---|---|---|
| Porch lights | Beside the back door, inside and out | A lot |
| String lights | Beside the back door, inside and out | A lot |
| Living room lamps | Beside the back door, inside | Some, through the glass doors |
| Kitchen lights | By the den door | Some, through the window |
| Den, bedroom, bathroom | Beside each door | A little |
| Shed | Just inside the shed: red, white or off | White hurts, red does not |

- **It adds up.** Every light left on brightens the sky and stops your eyes adapting, so faint stars and nebulae disappear.
- **Being in a lit room counts as white light.** Step from it into a dark yard and you need about a minute to see properly again.
- **It is your job.** The Field Guide has a "Turn off the lights" step that names whatever is still on and explains why it
  matters. Nothing stops you observing with the porch light on. You just see much less.

The house also has small things to play with. Press E to use them. The cuckoo clock follows game time.
The timer, record player, music box and toys run in real seconds. The coloured marks on the chimes are a tune.
These objects give no lesson credit and add no light.

## Setting up

| Step | What you do | If you skip it |
|---|---|---|
| Tripod | Carry it to the pad | – |
| Level | Trim the legs until the bubble centres | Polar alignment is harder |
| Head, bar, weights | Attach in order | Tube on first: it flops over |
| Tube, finder, diagonal, eyepiece | Click into place | No view, or nothing to aim with |
| Balance | Both axes: weights for one, sliding the tube for the other | Motor strains and slips, and the scope swings when you let go |
| Caps off | Remove the dust cap | A perfectly black view. Everyone does it once |
| Lock the mount down | Turn all four hand screws under the mount until they are tight | With fewer than two tight, the telescope falls. With two or three, the mount shifts |
| Rough alignment | Turn the mount until the watch compass shows true north, then tilt it until the scale matches the latitude in the shed notes. The prompts never give the number | Polaris is not in the polar scope at all |
| Polar align | Put Polaris on its mark in the mount's own polar scope, using the fine bolts | Targets drift |
| Hand controller | Plug it in, centre one bright star, then choose from a list and the mount goes there | You find things by hand |
| Align finder | Match finder and eyepiece on one object. Only the small-tripod lesson asks for this: everywhere else finders go on lined up, and only a slam or a fall moves them | You aim well and see nothing |

The alt-az skips the weights, balance and polar steps. The Dobsonian is a base, a tube, a finder and an eyepiece.

### Focusing

Every eyepiece focuses at a slightly different point, so each swap means refocusing. Far from focus, stars swell into rings;
at focus they snap to points. A coarse knob gets you close and a fine knob finishes.

**Bahtinov mask.** A slotted cap that clips over the front of the tube. Point at a bright star and it grows three spikes: two that
make a fixed X, and one that slides across as you turn the knob. When the middle spike sits exactly in the centre of the X, you
are in focus. Then take the mask off. Leave it on and everything is dim and spiky until you notice.

### Knocks and falls

Things have mass and can fall. Walk into the tripod and the polar alignment is off. Run into a light telescope and it goes over
and breaks into its parts, which you pick up. The heavy ones rock and stand. A tube on an unbalanced mount swings down and slams
into the legs. A slam or a fall moves the finder, and moves the mirrors in the Dobsonian, the Newtonian and the two big
Meridians. Stars then grow tails until you line the mirrors up again at the eyepiece. Nothing is ever broken for good.

### Weights and balance

Every part has its real mass, and the mount swings under real torque. Nothing is balanced by magic.

- **Right ascension (the arm):** choose how many weights to fit, then slide them along the bar. The 80 mm needs one small
  weight near the top. The 8" needs two. The 14" needs all three big ones, well down the bar.
- **Declination (the tube):** slide the tube forward or back in its clamp until it stays level by itself.
- **Order matters:** weights before tube going up, tube before weights coming down. Get it wrong and the heavy side drops.
- **Everything counts:** a bigger eyepiece, a Barlow or a finder scope moves the balance point, so check again after swaps.
- **How you do it:** put enough weight on, unlock the mount, choose one weight or the tube, and slide it. The next weight or a stop blocks it. Lock the mount when it stays level by itself.
  The board gives a rough position. It does not have to be exact.
- **What it affects:** a well-balanced mount tracks smoothly. A poor one tracks unevenly, and a bad one slips.

## Learning

**Lessons**, playable in order or not:

1. **Your first night.** Dobsonian and the Moon. Point, focus, change power.
2. **Small telescope on a tripod.** Refractor on the alt-az. Assembly, diagonal, finder alignment, and following Saturn by hand.
3. **A mount that follows the stars.** Equatorial mount from bare tripod to Saturn staying in view.
4. **Clusters and nebulae.** Lights off first, then dark adaptation and filters.
5. **Free play.** Any gear, any date, no instructions.

The Field Guide always shows one next action, plus one line on *why*. It never blocks you.

## Writing

- Short sentences and everyday words. Explain a technical word the first time, or leave it out.
- Say what to do, where the thing is, and one reason why. No jokes, metaphors or drama in instructions.
- Every claim has to be true in real life. Where the game is faster than life, say so ("in real life it takes 20 to 30 minutes").
- Directions such as "low in the south" are checked against the real sky for that night.
- Safety is real too: never point a telescope at the Sun, and never use a laser near aircraft.

## No HUD

The screen shows the yard and nothing else, with four small exceptions: a thin outline on whatever you can use, one line saying
**Press E to pick up the tripod**, a tiny dot where you are pointing, and faint key hints in the bottom-left corner. Everything else is a real object:

| You want to know | You look at |
|---|---|
| What to do next, what to look at, what you have seen | The Field Guide, which you take out of your pocket |
| What time is it? | The watch on your wrist |
| Where is north? | The compass ring on your watch, or the compass from the shed. The star marks true north |
| Is it level? | The bubble on the tripod |
| Is it balanced? | Which way the scope swings |
| Is it polar aligned? | The etched reticle in the polar scope |
| Is it in focus? | The view itself, or the Bahtinov mask |
| Where is my target? | A green laser pointer that follows your target |

**Headlamp.** Off, red or white. Red lets you work without hurting your night vision. White lights the whole yard, but when it
goes off your night vision is gone: far fewer stars show, and they come back a few at a time over about a minute. Nothing on screen
marks it. There is no fog, blur or flash.

## Looking

- The eyepiece view is a circle in the dark, sized to that eyepiece's real apparent field.
- Views are flipped the way each design flips them: mirrored through a diagonal, upside down in a Newtonian, the 8x50 finder and the polar scope.
- Focus makes rings out of stars. Air turbulence makes the planets shimmer.
- Nebulae are grey smudges, as they are to the eye. Lean in to look harder.
- Eyes adapt over about a minute. Porch lights and the white headlamp undo it; red light does not.

## The night

You start at dusk and it gets dark while you set up. The clock runs 12 times faster than real life while you walk about, and at real
speed when you look through anything or work close to a hand-guided telescope. One number, `CLOCK` in `game.ts`, sets that. When the
Sun is about to rise, the night ends and you see what you found.

Everything is worked out from one place on Earth (`SITE` in `ephem.ts`) and the real date, so the sky turns as it really does.

**How dark it is** comes from one figure: the brightness of the sky, added up from starlight, the glow of the town, the Moon (by phase
and height, using the standard Krisciunas and Schaefer formula), twilight and any lamp left on. That figure decides the colour of the sky, how many stars show, whether you see
the Milky Way, how nebulae look in the eyepiece, and how well you can see the yard. With no Moon the faintest star is about magnitude 6.
Under a full Moon it is about 4, and the yard has sharp shadows.

**Starting:** choose the time of year and the Moon, then start. Each choice is a real date. The lessons are in the Field Guide.

The Field Guide groups targets by how high they are now and by kind. Above 30 degrees the view is usually clearer. Below 8 degrees trees often get in the way.

The sky loads nearby fields of faint Gaia stars and maps of the light between them. In crowded globular clusters some stars are estimates. As more stars come into view, their light comes out of the unresolved glow. Castor, Porrima, Achird and 61 Cygni follow their measured orbits. The Trapezium counts separately from Orion at 100x and above.

## Comedy, in small doses

The flop, the dust cap, carrying a 14" tube (you walk slower and grunt), and a neighbour whose motion-sensor floodlight has terrible timing.

## Look and sound

The telescopes, buildings and plants are built in code. The furniture, floors, walls, deck, paving and roof use scanned models and surfaces, and your body moves with recorded human movement. The sky uses real survey data: 2.2 million catalogued stars, survey maps of the nebulae and galaxies, NASA's Milky Way map and NASA lunar terrain. Night is readable but dark, lit by a real Moon and by house lights you can turn off. Most sounds are recordings. The motors are generated.

Browsers cannot use a graphics card's ray tracing hardware, so light is traced in advance. `tools/bake-light.mjs` fires 128 rays from each of
about 70,000 points in the yard and stores how much sky each point sees and how much lamplight bounces to it. Run it again after moving a lamp
or anything big. Reflections on glass, metal and damp stone are traced live through the picture, so they only show things that are on screen.

## Scope

**First version:** everything above, one house and yard, 12 real nights by season and Moon, four chosen nights and tonight's real sky.
**Later:** watching the Sun with a solar filter, astrophotography (camera, guiding, stacking), money and a gear shop, dew and cloud, more sites, southern sky, touch controls.

## Technical

Three.js and TypeScript in the browser, WebGL 2, no server. Quality scales itself to hold a smooth frame rate. Progress is saved in the browser.
