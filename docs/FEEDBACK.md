# Feedback and to-do

Everything asked for, and where it stands. **Done** means built and checked in the running game.

| # | Asked for | Status | Notes |
|---|---|---|---|
| 1 | No HUD, only outlines and "Press KEY to do thing" | Done | Applies to everything below |
| 2 | Plain text that reflects real life | Done | Rules are in GAME_DESIGN.md under Writing |
| 3 | Better lighting and visual fidelity, first pass | Done | Lamps cast shadows and light the air, new shadows where things touch, denser lawn, sharper stone and siding |
| 4 | Fix the weird lighting bugs | Done | Stripes on walls, hard edges on the lawn, light through walls, black blades of grass |
| 5 | Lights feel low, or the player too tall | Done | Both were true. Eye level is 1.58 m and every lamp went up |
| 6 | Telescope physics: knock it over | Done | Run into it and it goes over; walk into it and it only shifts. The heavy 14-inch rocks but stands |
| 7 | Better audio | Done | Real recordings by surface, weight and material. Nobody has listened to it yet, so check the levels |
| 8 | A watch on your arm for the time | Done | V |
| 9 | Lower mouse sensitivity | Done | Half the old speed, and slower while zoomed in |
| 10 | Pick up the headlamp in the shed and put it on | Done | On a hook by the shed switch. L does nothing until you wear it |
| 11 | A red flashlight you can pick up and put back | Done | On the shelf by the shed switch. F turns it on and off |
| 12 | Only carry what your arms can hold | Done | Two hands for tripods, mounts, bases and big tubes |
| 13 | A key to drop what you hold, and pick it up again | Done | Q |
| 14 | No foggy screen going outside. Fewer stars at first, then more over time | Done | Nothing on screen changes. Stars fade in over about a minute |
| 15 | See your hands and arms | Done | Gloves and a jacket |
| 16 | A compass for polar alignment | Done | Its star marks true north, 8 degrees left of where the needle points |
| 17 | Small hint in the bottom-left corner: Tab, Field Guide | Done | It also shows keys for what you are holding |
| 18 | Keep track of feedback | Done | This file |
| 19 | A key for the laser pointer | Done | T. It works with no target, and shows its key |
| 20 | Moon centred in the finder but missing in the eyepiece | Done | It starts closer, the game says when it is off, and it is remembered |
| 21 | Go To needs a hand controller, after polar aligning | Done | Polar align, centre one star, then choose from the screen |
| 25 | More detail in lighting and graphics, with traced light and reflections, and smooth movement | In progress | Browsers have no hardware ray tracing, so light is traced in our own code. The first pass (#3) was not enough |
| 26 | The sky must move as it really does | Done | Checked against real positions through the night |
| 27 | One chosen place, by latitude and longitude, and everything worked out from it, so more places can be added | Done | One entry in ephem.ts. Southern places still need another way to polar align |
| 28 | A whole night: start at dusk, get truly dark, then dawn, and the night ends at morning | Done | Dusk to dawn, then a "Good morning" screen. The clock runs 12 times real speed on foot. Tune after playing |
| 29 | A properly dark sky. It looks too light for the Milky Way to show. The Moon's phase should set how light the yard is and how much you can see | Done | One sky brightness figure, from Sun, Moon, town and lamps, drives everything |
| 30 | A small dot to show where you are pointing, and easier targets | Done | Dot, and wider targets |
| 31 | Open doors must be solid. You can walk through them | Done | All of them, and they push you as they swing |
| 32 | The mouse sometimes flicks the view | Done | Impossible jumps are ignored |
| 33 | Stand close to fit a part | Done | About arm's reach |
| 34 | An unbalanced telescope swings through the tripod legs. It should slam into them | Done | The same check stops you pushing the tube through the legs |
| 35 | Crouch | Done | C. Not Ctrl, because Ctrl and W together closes a browser tab. Constellation lines are now N |
| 36 | Balancing: put enough weight on, unlock the mount, slide the weights until it stays level, lock it again | Done | Unlock, slide, lock |
| 37 | Notes on the shed wall with weights and what fits what | Done | A whiteboard. Figures come from the game's own balance sums |
| 38 | A slam into the legs should do damage | Done | Finder and mirrors go out of line. Hold R at the eyepiece to fix the mirrors |
| 39 | Adding a weight must not flip the telescope back up | Done | The heavy side falls, stops against the tripod and stays there |
| 40 | Explain why polar aligning works with the dust cap on | Done | The prompt and Field Guide now say so |
| 41 | Right click zooms in, to pick the exact part | Done | About 3 times, with a slower mouse |
| 42 | Really high fidelity. Exceptional nebulae, amazing moonlight and shadows in the yard, reflective surfaces | In progress | The main thing for the graphics step, with #25 and #29 |
| 22 | A simple start screen: just "Start new game", no settings | Done | Settings and lessons are in the Field Guide |
| 23 | Choose the time of year | Done | Four seasons, each a real date |
| 24 | Maybe choose the Moon: full, or not | Done | None, half or full |
| 43 | A compass on the watch as well | Done | True north is a star, magnetic north is N |
| 44 | See your arms all the time, as in other first-person games | Done | They swing as you walk and lag as you turn |
| 45 | Your arm must cover the highlight outline, not sit under it | Done | |
| 46 | The bubble level does not look real | Done | Glass, green liquid, a clear bubble that drifts and settles |
| 47 | How am I supposed to know which star is Polaris? | Done | A label in the polar scope, the laser, the lesson and a sketch in the shed |
| 48 | Rough alignment first: point the mount north by compass, set the altitude scale, then fine-tune | Done | Compass first, then the latitude scale, then the polar scope |
| 49 | You must not be able to look through the telescope while carrying something with both hands | Done | One small thing in a hand is still fine for looking |
| 50 | The whiteboard should be gear notes | Done | Weights, mounts, eyepieces and filters |
| 51 | With a filter in one hand you can take an eyepiece out but not put it back | Done | Filters also screw into an eyepiece while you hold both |
| 52 | The hand controller should be a thing you plug into the mount | Done | It is on the shelf by the shed light switch |
| 53 | Balancing: choose one weight at a time. Another weight blocks it and is not pushed along | Done | W and S choose, A and D slide |
| 54 | The sky needs to look more real | In progress | First pass done: star brightness, Milky Way, dusk cloud, meteors. See the plan below |
| 55 | The Moon may be too bright | Done | Dark sky beside it in the eyepiece, a smaller glow, dimmer moonlight |
| 56 | Your latitude written on the whiteboard | Done | |
| 57 | A sketch of Polaris and the stars around it on another shed wall, with Polaris circled in white marker | Done | From the real star positions |
| 58 | Focus is not fine enough | Done | Several steps inside the sharp zone of every telescope. Scroll fast for big moves |
| 59 | Clean up the on-screen text and hints | Done | Mocked up first, then built: one main action in the middle, small keys at the lower left |
| 60 | Things in the house you can use for no good reason: doors, taps and so on | Done | Every door, tap, drawer, burner, the fridge, toaster, computer and more |
| 61 | Easter eggs in a few places | Done | A gnome, a duck, glowing stars and a few more |
| 62 | Kitchen blinds you can close, so a light can stay on | Done | Kitchen blind and curtains. Closed, they keep the light in |
| 63 | The sink looks bad, and many things still look too low in detail | Done | Modelled kitchen and bathroom, scanned furniture, floors, walls, deck, paving and roof |
| 64 | The hands look wrong | In progress | Second rebuild under way in its own thread |
| 65 | Sit in the chairs | Done | Chairs, sofa, bed, and more |
| 66 | Tilting the mount must be separate from pointing it north, and the prompts must not give the answer | Done | R turns, Z tilts. The latitude is only in the shed notes |
| 67 | Polar aligning has three parts: turn it roughly north by the watch, set the altitude, then turn the side bolts while looking in the polar scope | Done | Played start to finish with real keys |
| 68 | You should aim exactly where a weight goes on the bar. The second cannot pass the first. It needs real animation, and the hands look bad holding it | In progress | Aiming, blocking and the sliding movement are done. The hands are part of 86 |
| 69 | A small clock over the shed door that counts down to the next part of the night | Done | It counts to full dark, first light and so on |
| 70 | Every action should walk you to the right place first, such as behind the telescope to aim it | Done |  |
| 71 | The Little Dipper is hard to see | Done | Bright stars are much brighter than faint ones |
| 72 | The simulation is still too janky to finish a polar alignment | Done | All six telescopes were assembled, and one mount polar aligned, with real key presses |
| 73 | L should do nothing when you are not wearing the headlamp, with no message | Done |  |
| 74 | A RED LIGHTS ONLY poster | Done | By the shed door |
| 75 | Nothing on screen should over-explain. You find the hints around you. Only the Field Guide explains | Done |  |
| 76 | String lights and other lamps should affect your eyes like the headlamp does | Done |  |
| 77 | Polaris does not stand out in the polar scope, and should not be labelled there | Done | Bright stars must look much brighter than faint ones |
| 78 | You cannot tell when the mount is polar aligned, and a mount that is not level could not be aligned | Done | The small circle lights up when Polaris is in place. A mount that is not level can still be aligned |
| 79 | Every piece of gear should have a short note on how to use it, kept with the item so new gear brings its own | Done | `HOW` in `specs.ts`, shown on the Gear page |
| 80 | After leaving the hand controller and moving the telescope, there was no way to send it to a star again | Done |  |
| 81 | You need a real body, not loose arms | In progress | One body moved by recorded people, with a shadow and a reflection. The view of your own arms is part of 86 |
| 82 | Stars at high power do not look like stars | Done | They should be dazzling, shimmer and break up as the air moves |
| 83 | Far more depth and visual fidelity in everything | In progress | House, yard and shed now use scanned surfaces. The arms are next |
| 84 | The sky must look as realistic as possible. It is the most important part of the game | Done | Checked by eye, in the finder, polar scope and eyepieces. More can always be added |
| 85 | Real star charts, loaded piece by piece as you point the telescope | Done | 2.2 million stars in tiles, plus faint stars round each target. A larger download is not needed yet |
| 86 | The arms still look bad in your own view | In progress | The hands float like claws and the forearms barely show. Being rebuilt in its own thread |
| 87 | Would Dasengine be a better base than Three.js? | Decided | Not now. It would mean rewriting the game in Rust, and it does not fix the arms. Look again for several players in one yard |
| 88 | After fitting a low part you stayed crouched | Done | You stand up again |
| 89 | Pointing at the diagonal offered to remove it while the eyepiece was still in it | Done | It takes the eyepiece out first |
| 90 | The sky must be perfect: extraordinarily in-depth and accurate | In progress | Positions now checked in tests against NASA/JPL Horizons. Added: bending of light by the air, moon shadows on Jupiter, the Red Spot's real drift, Saturn's five brightest moons, lunar eclipses, zodiacal light, five stars that change, Comet NEOWISE in July 2020, satellites and aeroplanes. About 40 more deep-sky objects are being added in their own thread |
| 91 | Lots of fun little Easter eggs in the house, and depth everywhere | In progress | In its own thread |
| 92 | A pink glowing ball in the dusk sky looks bad; stars must not be glowing balls | In progress. Bright stars had a false ring and a wide glow that only showed on high-density screens. Both removed |
| 93 | Aiming at Vega shows no bright star | In progress. Bright stars show at dusk; they show in the finders at the right size; the red dot adds light and does not cover the star |
| 94 | Whatever you point at must be the same in every view, and zooming in must be true | In progress. Every view is drawn at its exact magnification. Measured: 1x, 8x, 51x and 226x, target centred |
| 95 | Polar alignment does not work by hand | Open |
| 96 | The mount locks to the tripod with four hand screws you tighten yourself | Open |
| 59 | Clean up the on-screen text and hints | In progress | Mockups first, in a separate thread. Then choose one |
| 60 | Things in the house you can use for no good reason: doors, taps and so on | In progress | |
| 61 | Easter eggs in a few places | In progress | |
| 62 | Kitchen blinds you can close, so a light can stay on | In progress | |
| 63 | The sink looks bad, and many things still look too low in detail | In progress | |
| 64 | The hands look wrong | In progress | |
| 65 | Sit in the chairs | In progress | Outside and in every room |
| 66 | Tilting the mount must be separate from pointing it north, and the prompts must not give the answer | In progress | R turns, Z tilts. The latitude is only in the shed notes |
| 67 | Polar aligning has three parts: turn it roughly north by the watch, set the altitude, then turn the side bolts while looking in the polar scope | In progress | |
| 68 | You should aim exactly where a weight goes on the bar. The second cannot pass the first. It needs real animation, and the hands look bad holding it | In progress | |
| 69 | A small clock over the shed door that counts down to the next part of the night | In progress | |
| 70 | Every action should walk you to the right place first, such as behind the telescope to aim it | In progress | |
| 71 | The Little Dipper is hard to see | In progress | |
| 72 | The simulation is still too janky to finish a polar alignment | In progress | Do one start to finish with real keys, then fix what gets in the way |
| 73 | L should do nothing when you are not wearing the headlamp, with no message | In progress | |
| 74 | A RED LIGHTS ONLY poster | In progress | |
| 75 | Nothing on screen should over-explain. You find the hints around you. Only the Field Guide explains | In progress | |
| 76 | String lights and other lamps should affect your eyes like the headlamp does | In progress | |
| 77 | Polaris does not stand out in the polar scope, and should not be labelled there | In progress | Bright stars must look much brighter than faint ones |
| 78 | You cannot tell when the mount is polar aligned, and a mount that is not level could not be aligned | In progress | |
| 79 | Every piece of gear should have a short note on how to use it, kept with the item so new gear brings its own | In progress | A Gear page in the Field Guide |
| 80 | After leaving the hand controller and moving the telescope, there was no way to send it to a star again | In progress | |
| 81 | You need a real body, not loose arms | In progress | Shoulders, elbows, torso, legs and a shadow |
| 82 | Stars at high power do not look like stars | In progress | They should be dazzling, shimmer and break up as the air moves |
| 83 | Far more depth and visual fidelity in everything | In progress | Scanned materials and models instead of flat, coded surfaces, then a lighting pass |
| 84 | The sky must look as realistic as possible. It is the most important part of the game | Open | Comes before the furniture and the house: by eye, in the finder, and in every eyepiece |
| 85 | Real star charts, loaded piece by piece as you point the telescope | Open | Built ahead from public surveys into the game's own files. The game never calls another service. Anything very large becomes a download button, and is kept by the browser |
| 86 | Relax the hands while walking, grip each part and keep the sleeves and watch clear | In progress | Checked walking, carrying, fitting, balance, controls and mirrors. Long reaches still stretch the arms. |
| 90 | Give all five rooms more depth and signs of life | Done | Trim, textiles, prints, furniture and small details in all five rooms |
| 91 | At least fifteen more things to play with and secrets to find indoors | Done | 18 objects with sound and motion, tested with lights on, off and red |

## Next: the sky

A long, careful pass on how the sky looks and how it is simulated. The aim is what a real observer sees with that telescope under that sky: magnificent, never exaggerated.

- Detailed views of the Moon at every power.
- Eyepieces that behave like real ones.
- The Pleiades and Orion first, then the other nebulae, clusters and galaxies (#25, #42).
- Different levels of light pollution (Bortle classes), set by picking a place on a map. The place also sets latitude, sky and time. Today the yard is fixed at about 21.1 magnitudes per square arcsecond, which is Bortle 4. `town` in `src/sky/light.ts` sets it.
- The sky by eye: star colours and sizes, the Milky Way, dusk, haze and cloud (#54).

## Later

Watching the Sun by day with a solar filter, astrophotography, gear shop, dew and cloud, more places, southern sky, touch controls.
