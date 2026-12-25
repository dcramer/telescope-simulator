# Telescope Simulator: notes for coding agents

First-person browser game about setting up a telescope in a backyard. Three.js, TypeScript, Vite, WebGL 2. No server.
Design: `docs/GAME_DESIGN.md`. Feedback and to-dos: `docs/FEEDBACK.md`.

## Save tokens

- **Many source lines are over 500 characters.** Never print a whole file. Find the line with `grep -n`, then `sed -n '40,60p' file | cut -c1-400`.
- Use the map below before searching. Do not read `package-lock.json`, `dist/`, `public/` or `node_modules/`.
- Read only the design doc section you need: `grep -n '^##' docs/GAME_DESIGN.md`.
- Trim command output with `tail`, `grep` or `cut`. Do not reread a file you just edited.
- Put screenshots into one contact sheet with `montage` and look at that once.
- Make related edits together, then check once. Run independent checks at the same time.
- Do small jobs yourself. Start helper agents only for large, separate jobs, with a short, exact brief.
- Keep replies and docs short. Keep this file short too.

## Where things are

| Path | What |
|---|---|
| `src/game/game.ts` | Main loop, input, carrying, fitting, prompts, camera. Largest file, so always grep it |
| `src/game/lessons.ts`, `notebook.ts` | Lessons, nights, and the Field Guide |
| `src/game/physics.ts`, `arms.ts`, `pad.ts`, `audio.ts` | Falls, hands, hand controller, sound |
| `src/gear/specs.ts`, `rig.ts`, `models.ts` | Real gear figures, balance and assembly rules, 3D models |
| `src/sky/ephem.ts`, `light.ts`, `sky.ts` | Place, date and positions; how dark it is; drawing the sky |
| `src/sky/orbits.ts`, `comet.ts`, `passes.ts` | Orbits, refraction and changing stars; the comet; satellites and aeroplanes |
| `src/sky/deepsky.ts`, `catalog.ts` | Nebulae and galaxies; the list of targets |
| `src/sky/stars.ts`, `speckle.ts` | Real stars, loaded in tiles; how a star looks at high power |
| `src/game/body.ts` | Your body: one model with bones, moved by recordings (`tools/build-body.py`, `build-moves.py`) |
| `src/world/things.ts` | Everything in the house you can use |
| `src/world/yard.ts`, `house.ts`, `plants.ts`, `traced.ts` | Yard, house, plants, and light traced ahead of time |
| `src/core/pipeline.ts`, `optics.ts` | Picture effects and reflections; the view through the telescope |

## Checks

- Always: `npx tsc --noEmit` and `npm test`. Before a release: `npm run build`.
- Anything you can see: run `npm run dev`, then `node tools/shots.mjs <url> <script.mjs>` and look at the pictures. In dev, `window.game` is the running game and `window.ready` turns true once it has loaded.
- Aim for a steady 60 frames a second. Measure before and after any graphics change.
- After moving a lamp or anything big in the yard: `node tools/bake-light.mjs <dev url>`.
- Say what you did not check. Sound can be measured, but only a person can hear it.

## Game rules

- **No HUD.** Allowed: a thin outline on usable things, one "Press E to ..." line, a tiny aiming dot, and small key hints at the bottom left. Everything else is a real object: watch, compass, bubble level, whiteboard, Field Guide.
- **True to real life.** Real steps in the real order, real weights, formulas and sky positions. Say so where the game is faster than life.
- **Plain text.** Short sentences and everyday words. No jokes, metaphors or drama in instructions. Say what to do, where it is, and one reason why.
- **Mistakes are physical.** Things fall, swing and slam. Nothing is broken for good, and nothing passes through anything solid.
- **Hands are limited.** Carry parts, put them back, and stand close to fit them. No quick swaps.
- **Night vision has no screen effect.** No fog, blur or flash. Fewer stars show, and they return slowly.
- **Smooth controls come before graphics.** Then aim for very high visual quality.

## Code rules

- Work out the sky and time from `SITE` and the date. Never hard-code a position.
- `nightLight()` in `light.ts` is the only source of how bright the night is.
- A material with its own `onBeforeCompile` must also call `traced()`, or it misses the traced light.
- The game only loads its own files. Never call another service while it runs. `tools/build-sky.py` turns public surveys into those files.
- Use only assets whose licence allows it, and credit each one in `CREDITS.md` or `docs/AUDIO_CREDITS.md`.
- The repo is public. Never commit secrets, private email addresses, machine names or home folder paths.

## Working

- Add every piece of feedback to `docs/FEEDBACK.md`, and mark it Done only once it is checked.
- Update the design doc when behaviour changes.
- Commit to `main` and push it. Do not open pull requests. Run the checks and look for private details first.
