# Validation record

## Scope

- Product: the whole game, `dist/index.html` and its assets, built from `src/`, `index.html` and `public/`.
- This round answers an independent review. The findings, what changed and how each was checked are below.
- Assumptions: "open" levels means every quest can be picked from the start; the arcade's
  `window.PlayToEarn` is optional.

## Tools used

Node 24, TypeScript 5.7.3, esbuild 0.24.2 (native), Blender 4.0.2, and headless Chromium through Playwright
1.56.1 with software WebGL. Test scripts lived in `test/scratch/` and are not part of the delivery.

The first round had no working browser or Blender. Both worked this time, so the rendered checks it listed as
missing were run on the final export.

## Review findings

| Finding | Change | Checked by |
| --- | --- | --- |
| Models were boxes built in three.js | All dogs, the player and the park props are Blender meshes: `tools/blender/build_models.py`, `art/pet-every-dog.blend`, `public/models/*.glb`, loaded by `src/models.ts` | 179 models, 36,848 triangles exported; every one viewed in a gallery render and in play |
| The last pet could lose, or pay the next round | `finish()` settles the round on the last pat (`src/main.ts:417`); only the end screen waits 0.9 s, on the frame clock | Last pat, then P and an expired timer: `start, task, task, end` at once and a win on 10/10. The next round began at 0/10 with only `start`. A last pat with 0.01 s left also wins |
| A level could start with fewer dogs than its goal | `src/layout.js` holds one set of dog places; `src/levelRules.js:56` refuses a level over its capacity and `placeDogs()` always fills the count | The reported file is refused in Node and skipped in the game. 43 dogs on the trampoline and 80 on pond plus rest start with 43 and 80. 1,452 random accepted levels: none short |
| Quest 4 could span the park | Below spread 0.95 all dogs share one patch of radius `8 + 30 * spread`; from 0.95 up every area gets dogs first | 300 seeds each. Farthest pair: 23, 34, 49 and 61 m for quests 1 to 4. Quest 5 had all seven areas every time |
| Dogs roamed too far | `wanderRadius` 0.54 in all five quests; a run is laps inside that circle | Quest 5, 18 s, 70 dogs: farthest 0.52 m from home |
| Dogs never went inside things | "Door" homes sit in tunnel mouths and doorways; small breeds walk 0.5 m in, rest, and come out | Same run: all seven doorway dogs went in or out 1 to 3 times each |
| The hint left out one-dog areas | Built from the areas of all dogs (`src/main.ts:294`) | 60 seeded rounds, nine with a one-dog area: none left out |
| Blocked storage stopped the game | `src/store.ts` guards every read and write and falls back to memory | With `localStorage` throwing: menu loads, a round is won, the best score shows, mute works |
| Quest 5 alone on a second row | 54px tracks, 4px gap, 2px chip padding up to 480px, and 16px side padding on the menu panel | One row at 390 and at 360. At 320 it wraps |
| Jump ignored the keyboard | `onPress()` acts on press and on click, never both | Space, Enter and tap each jump once. Also works with the stick held |

Jump does not rely on `click` alone, as the review suggested. A test confirmed that Chromium sends
`pointerdown` but no `click` for a second finger while a first one is held, so click alone would stop a player
from jumping while running. Pet had that fault already and now uses the same handler.

Changes that followed from these:

- Quests 3 and 4 now have 280 and 320 seconds (were 330 and 380), because their routes are shorter.
- Dog houses moved closer together, and the fountain, pause table and log moved a little: with real models it
  showed that the boardwalk ran through a dog house and the pause table, and the fountain stood inside another
  dog house.
- On the end screen only one button is styled as the main action.

## Other checks on the final build

| Check | Result |
| --- | --- |
| `npm run build` (`tsc --noEmit`, then esbuild) | Passed; `game.js` about 600 KB, models about 940 KB |
| `npm run validate-levels`, and both examples in `LEVELS.md` | All ok |
| Design probe `taste.mjs` at 320, 390 and 1440 | 16 of 16 passed |
| Real mouse clicks on eight dogs, three each | All eight petted |
| Bot playing with real key presses | Won quest 1 and quest 4. On quest 5 it had petted 50 of 70 dogs when its 80-second test limit ended, so quest 5 was not played to a win this way |
| Reach | All 2,171 dog places can be reached on foot from the start |
| Trampoline | The player bounces to 2.6 m |
| Broken model file | The menu says the park could not be loaded, and Start stays disabled |
| Console | No errors or warnings, except the intended message for a skipped level |
| Drawing work, quest 5 at 1280x800 | About 230 draw calls and 136,000 triangles a frame (255 and 20,000 with the old boxes); 34 frames a second on the software renderer, 44 before |
| `cover.webp` | 1280x800 screenshot of the final models in play |

## Better Interface review (six domains)

| Domain | Checked | Not checked |
| --- | --- | --- |
| Accessibility | Native buttons, labels, dialog focus, `inert` HUD, live toasts; Jump and Pet by keyboard; focus ring seen on the end screen; probe targets and motion | Screen reader session, zoom to 200% |
| Layout | Menu at 320, 360, 390 and 1440, play at 390 and 1440, end screen at 1000; no sideways scroll | Landscape phone, notched device |
| Writing | Hint names every area; the level error says which area is full and its limit | None |
| Typography | Probe type sizes and faces; title and chips fit at 360 | None |
| Colors | Probe contrast on rendered text | Contrast of touch buttons over a moving scene |
| UI | One main action per screen, one frame style; probe chrome | None |

Findings in this review, all fixed: two primary buttons on the end screen (`src/main.ts:343`), chip text wider
than its chip at 360 (`src/style.css:161`), Pet ignored by a second finger (`src/main.ts:542`).

## Limitations

- No physical phone and no hardware GPU were available. Frame rates above come from a software renderer.
- Sound was not listened to.
- The follow camera does not avoid props, so a dog house or tree can hide the player for a moment.
