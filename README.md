# Pet Every Dog!

A pixel art 3D dog park game for the browser. Run around a big park with a meadow, a shady grove, a
pond with a sand beach, an agility course with ramps and tunnels, a ground-level trampoline pad, a
winding boardwalk and a rest area with dog houses and picnic tables. Walk up to each dog and click or
tap it three times to pet it. Every dog gets a happy dance, a happy bark and floating hearts. Pet
every dog before the timer runs out.

Every model (22 dog coats across 15 breeds, the player and the park props) is made in Blender and loaded
as local glTF files by three.js. The game is written in TypeScript, bundled with esbuild into a static site in `dist/` that uses only
relative paths, so it runs from any folder or gateway path with no server code.

## How to play

- **Goal:** pet every dog in the quest. A dog counts once you have clicked, tapped or pressed E on it
  three times while standing close (the hearts above a dog show your progress; they appear when you
  are close enough).
- **Lose:** the timer reaches zero.
- **Score:** 100 per dog, 25 per coin, 250 per task, plus 10 per second left when you win. The best
  score for each quest is kept in this browser (`localStorage`), or until the page closes if the browser
  blocks storage.
- **Coins:** gold coins lie around the dogs' part of the park. Run through one to grab it. About one in
  four sits up high: climb a ramp, jump onto a picnic table or bounce on the trampoline to reach it.
- **Tasks:** pet every dog in one park area (for example the agility course) to finish a task, and
  finishing the quest is one more. Coins and tasks for the round show in the top bar and on the end
  screen.
- **Quests:** 1 to 5 have 10, 20, 40, 50 and 70 dogs. Quests 1 to 4 pick one round patch of the park at
  random (about 23 m to 61 m across) and place every dog inside it; only quest 5 uses the whole park, with
  dogs in all seven areas. Each dog stays within about 10 square feet of where it started: walking,
  running laps, playing, or going in and out of a tunnel or a dog house.

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | W A S D or arrow keys | Drag the stick, bottom left |
| Run | Hold Shift | Push the stick all the way |
| Jump | Space | Jump button |
| Pet a dog (one pat) | Click the dog, or press E or Enter next to it | Tap the dog, or the Pet button |
| Look around | Drag with the mouse, or J and L | Drag anywhere on the park |
| Pause | Esc or P, or the Pause button | Pause button |
| Restart after a round | R, or Play again | Play again |
| Sound on or off | Sound button | Sound button |

Nothing plays before your first click, tap or key press. All sounds are made in code with the Web
Audio API.

## Install, preview and rebuild

Needs Node 18 or newer.

```sh
npm install          # three, plus esbuild and TypeScript for the build
npm run build        # tsc --noEmit, then tools/build.mjs writes dist/
npm run preview      # serves dist/ at http://localhost:4173/ (Ctrl+C to stop)
npm run typecheck    # tsc --noEmit only
npm run validate-levels
node tools/validate-level.mjs public/levels/quest-1.json
npm run models       # only after changing a model: needs Blender 4.0 or newer on the PATH
```

`npm run models` runs `tools/blender/build_models.py` in Blender without a window. It writes
`public/models/dogs.glb`, `public/models/park.glb` and the editable `art/pet-every-dog.blend`. The exported
files are committed, so building the site does not need Blender. Blender's glTF exporter needs `numpy`; if a
Linux package of Blender leaves it out, install it for the Python that Blender uses.

`dist/` is committed and is what gets published. Rebuild it after any change in `src/`, `public/` or
`index.html`. You can also open `dist/` through any static file server; opening `index.html` straight
from disk will not load the quest list, because browsers block `fetch` on `file://`.

## Project layout

| Path | What it holds |
| --- | --- |
| `index.html` | Page shell: first screen, HUD, pause and end dialogs, touch controls, share tags |
| `src/main.ts` | Rounds, input, HUD, petting, coins, tasks, scoring, camera and the PlayToEarn reports |
| `tools/blender/build_models.py` | Builds and paints every model in Blender and exports it |
| `art/pet-every-dog.blend` | The same models as an editable Blender file |
| `public/models/` | `dogs.glb` and `park.glb`, loaded by the game |
| `src/models.ts` | Loads the two model files and hands out their geometry |
| `src/layout.js` | Park layout without graphics: areas, walkable grid, dog places and placement; shared with the level checks |
| `src/park.ts` | The visible park: models set out on the layout, over pixel textured ground |
| `src/breeds.json` | Breed sizes and coat colors, read by Blender and by the game |
| `src/dog.ts` | Dog posing and behaviors |
| `src/store.ts` | Saved scores and sound setting, kept in memory when the browser blocks storage |
| `src/player.ts` | The player character and movement |
| `src/audio.ts` | Synthesized sound effects and mute |
| `src/pixel.ts` | Pixel textures: grass, hearts, coins, sparkles |
| `src/levelRules.js` | Level checks shared by the game and `tools/validate-level.mjs` |
| `src/style.css` | Design tokens and UI styles (see `DESIGN.md`) |
| `public/levels/` | Quest files and `index.json` (see `LEVELS.md`) |
| `public/cover.webp` | 1280x800 picture of the game in play, copied next to `dist/index.html` |
| `tools/` | Build, preview and level validators |

## Arcade reporting

The game holds no money and no address and makes no network requests beyond loading its own level and
model files. It only calls an object the arcade may put on the page, and plays the same without it:

- `window.PlayToEarn?.start()` when a round starts, including restarts.
- `window.PlayToEarn?.coin()` for each coin picked up.
- `window.PlayToEarn?.task()` for each task finished (an area cleared, or the quest won).
- `window.PlayToEarn?.end()` once when a round ends: won, lost, restarted or left for the menu. A win is
  settled and reported on the last pat; only the end screen waits for that dog's happy dance.

A round can report at most 60 coins and 8 tasks (1000 at 10 and 50), which the level checks enforce
and `src/main.ts` caps again.

## Notes and limitations

- Models are low-poly Blender meshes painted per face, with no textures. The pixel look comes from
  rendering them at a low resolution and scaling up without smoothing. The flat ground surfaces (grass,
  sand, water, turf) and the small sprites (hearts, coins) are pixel textures drawn in code.
- `window.__ped` exposes read access to the round and a timer shortcut for automated checks. It does not
  change normal play.
- See `VALIDATION.md` for what was checked on this machine and what could not be.
