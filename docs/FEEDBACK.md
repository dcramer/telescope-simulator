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
| 43 | A compass on the watch as well | In progress | |
| 44 | See your arms all the time, as in other first-person games | In progress | |
| 45 | Your arm must cover the highlight outline, not sit under it | In progress | |
| 46 | The bubble level does not look real | In progress | |
| 47 | How am I supposed to know which star is Polaris? | In progress | |
| 48 | Rough alignment first: point the mount north by compass, set the altitude scale, then fine-tune | In progress | |
| 49 | You must not be able to look through the telescope while carrying something with both hands | In progress | |
| 50 | The whiteboard should be gear notes | In progress | |
| 51 | With a filter in one hand you can take an eyepiece out but not put it back | In progress | |
| 52 | The hand controller should be a thing you plug into the mount | In progress | |
| 53 | Balancing: choose one weight at a time. Another weight blocks it and is not pushed along | In progress | |
| 54 | The sky needs to look more real | In progress | |
| 55 | The Moon may be too bright | In progress | |

## Later

Watching the Sun by day with a solar filter, astrophotography, gear shop, dew and cloud, more places, southern sky, touch controls.
