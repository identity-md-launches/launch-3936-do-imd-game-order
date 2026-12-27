# Pet Every Dog!

A pixel art 3D dog park game for the browser. Run around a big park with a meadow, a shady grove, a
pond with a sand beach, an agility course with ramps and tunnels, a ground-level trampoline pad, a
winding boardwalk and a rest area with dog houses and picnic tables. Walk up to each dog and click or
tap it three times to pet it. Every dog gets a happy dance, a happy bark and floating hearts. Pet
every dog before the timer runs out.

Built with three.js and TypeScript, bundled with esbuild into a static site in `dist/` that uses only
relative paths, so it runs from any folder or gateway path with no server code.

## How to play

- **Goal:** pet every dog in the quest. A dog counts once you have clicked, tapped or pressed E on it
  three times while standing close (the hearts above a dog show your progress; they appear when you
  are close enough).
- **Lose:** the timer reaches zero.
- **Score:** 100 per dog, 25 per coin, 250 per task, plus 10 per second left when you win. The best
  score for each quest is kept in this browser (`localStorage`).
- **Coins:** gold coins lie around the dogs' part of the park. Run through one to grab it. About one in
  four sits up high: climb a ramp, jump onto a picnic table or bounce on the trampoline to reach it.
- **Tasks:** pet every dog in one park area (for example the agility course) to finish a task, and
  finishing the quest is one more. Coins and tasks for the round show in the top bar and on the end
  screen.
- **Quests:** 1 to 5 have 10, 20, 40, 50 and 70 dogs. Small quests keep the dogs close together; only
  quest 5 spreads them over the whole park. Dogs are placed at random every round.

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
```

`dist/` is committed and is what gets published. Rebuild it after any change in `src/`, `public/` or
`index.html`. You can also open `dist/` through any static file server; opening `index.html` straight
from disk will not load the quest list, because browsers block `fetch` on `file://`.

## Project layout

| Path | What it holds |
| --- | --- |
| `index.html` | Page shell: first screen, HUD, pause and end dialogs, touch controls, share tags |
| `src/main.ts` | Rounds, input, HUD, petting, coins, tasks, scoring, camera and the PlayToEarn reports |
| `src/park.ts` | The park: areas, props, walkable height grid, blocked cells, dog spots |
| `src/dog.ts` | 15 dog breeds built from boxes, with colors, sizes and behaviors |
| `src/player.ts` | The player character and movement |
| `src/audio.ts` | Synthesized sound effects and mute |
| `src/pixel.ts` | Pixel textures: grass, hearts, coins, sparkles |
| `src/levelRules.js` | Level checks shared by the game and `tools/validate-level.mjs` |
| `src/style.css` | Design tokens and UI styles (see `DESIGN.md`) |
| `public/levels/` | Quest files and `index.json` (see `LEVELS.md`) |
| `public/cover.webp` | 1280x800 picture of the game in play, copied next to `dist/index.html` |
| `tools/` | Build, preview and level validators |

## Arcade reporting

The game holds no money and no address and makes no network requests beyond loading its own level
files. It only calls an object the arcade may put on the page, and plays the same without it:

- `window.PlayToEarn?.start()` when a round starts, including restarts.
- `window.PlayToEarn?.coin()` for each coin picked up.
- `window.PlayToEarn?.task()` for each task finished (an area cleared, or the quest won).
- `window.PlayToEarn?.end()` once when a round ends: won, lost, restarted or left for the menu.

A round can report at most 60 coins and 8 tasks (1000 at 10 and 50), which the level checks enforce
and `src/main.ts` caps again.

## Notes and limitations

- The brief mentions Blender. No Blender was available for this build, so every model (dogs, player,
  props) is built in code from boxes in three.js. That keeps the export to one script with no model
  files and matches the blocky pixel look. The pixel look comes from rendering at a low resolution and
  scaling up without smoothing.
- `window.__ped` exposes read access to the round and a timer shortcut for automated checks. It does not
  change normal play.
- See `VALIDATION.md` for what was checked on this machine and what could not be.
