# Validation record

## Scope and assumptions

- Product: the whole game, `dist/index.html` and its assets, built from `src/`, `index.html` and `public/`.
- Flows: first screen and quest choice, start, move, pet, coins, area tasks, win, lose by timer,
  restart, pause, leave to menu, sound toggle, level loading and validation.
- Assumptions: "open" levels means every quest can be picked from the start; "Blender" could not be
  used, so models are built in code (see README); the arcade's `window.PlayToEarn` is optional.

## Machine limits met during this run (stated plainly)

- The disk holding the repository had about 5 MB free when work started and under 2 MB at the end.
  `npm install` of the dev tools failed with `ENOSPC`, so TypeScript 5.7.3, `@types/three` 0.170.0 and
  esbuild 0.24.2 were unpacked into `/dev/shm`, outside the repository. That mount is `noexec`, so the
  build ran on `esbuild-wasm` 0.24.2 (same API and version) instead of the native binary.
  `package.json` and `package-lock.json` list the normal packages; `npm install && npm run build` is the
  standard path on a machine with free space.
- Headless Chromium could not start: the installed build fails with
  `libglib-2.0.so.0: cannot open shared object file`, and the Playwright copy the probe loads asks for
  chromium build 1255, which is not installed. No browser could render the export, so **no rendered
  check, screenshot of the live page, console capture or real interaction run was performed.**

## Verification actually run

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `tsc --noEmit -p .` (TypeScript 5.7.3) | Exit 0 |
| Production build | `tools/build.mjs` via esbuild-wasm 0.24.2 | Wrote `dist/assets/game.js` (about 540 KB), `dist/assets/game.css`, copied `public/` and `index.html` |
| Level files | `node tools/validate-all.mjs` | `quest-1` to `quest-5`: ok, exit 0 |
| One level | `node tools/validate-level.mjs public/levels/quest-5.json` | `ok`, exit 0 |
| Bad level | validate a file holding only `id` and `name` | `missing field "dogs"`, exit 1 |
| Game logic in Node | the real `src/park.ts`, `src/dog.ts`, `src/player.ts` bundled and run headless (test/scratch) | 1600 ground spots plus 102 spots on or inside things, in all seven areas. Pond blocked, meadow open, trampoline bouncy, A-frame peak 1.48 m, table 0.86 m, boardwalk 0.30 m. The player walks forward 12.6 m in 2 s, bounces to 2.66 m on the trampoline (so the coins placed 2.6 m up need a bounce), and stops at the water edge (z -27.99 against -28). 26 dogs of 13 breeds; after 30 s of simulated time the widest wander was 1.43 m against a 1.5 m limit. States seen: sit, idle, lie, play, shake, run, jump. Taps 1 and 2 return not done, tap 3 completes the pet and starts the dance, tap 4 is ignored. A level with `dogs: 0` is rejected |
| Cover image | real scene graph rendered by a small software rasterizer, encoded as lossless WebP, then decoded by a separate decoder | 1280x800, decoded to the last bit; the decoded picture was inspected and shows the player petting a dog with hearts, coins, the boardwalk and dogs at the rest area |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out /dev/shm/taste` | Did not run: `render` failed with `browserType.launch: Executable doesn't exist at .../chromium_headless_shell-1255/...`, exit 2. `/dev/shm` was used for `--out` because the repository disk was full |

## Better Interface review (six domains)

Coverage is from source and the checks above. Everything that needs a rendered page is listed as
unperformed.

| Domain | Status | What was checked | Unperformed |
| --- | --- | --- | --- |
| Accessibility | Checked (source) | Native buttons everywhere; labelled icon button; `role="status"` toasts; dialogs with `aria-modal` and focus moved on open; HUD `inert` behind pause; keyboard path for every action (move, jump, pet with E or Enter, pause with Esc, restart with R); visible `:focus-visible` ring; 44px minimum controls; reduced motion stops CSS transitions and the menu camera orbit | Screen reader session, rendered focus visibility, zoom to 200%, real touch device |
| Layout | Checked (source) | One centered panel per screen; HUD wraps on narrow widths; touch controls inset by safe areas; toast moved above them; short-landscape rules keep Start on the first screen; page scroll disabled | Rendered overflow at 320, 390 and 1440, panel height at 390x844 |
| Writing | Checked (source) | Verb-first actions (Start, Resume, Restart quest, Leave to menu, Play again, Next quest, Choose quest); one sentence on how to play next to the Start action; errors say what to do ("Get closer to Biscuit to pet", "No quests could be loaded. Reload the page to try again.") | None beyond rendering |
| Typography | Checked (source) | One family, three weights, four size tokens (five sizes counting the 720px title step); tabular numbers in HUD and results; balanced headings; no caps or tracking | Rendered wrapping of the title at 320 |
| Colors | Checked (computed from token hex, not measured) | `--ink-soft` on `--paper` about 6.9:1; `--ink-soft` on `--paper-2` about 6.0:1; white on `--accent` about 5.9:1; white on `--warn` about 6.6:1; `--ink` on `--paper` well above 4.5:1 | Contrast on the rendered page, including the toast and touch buttons over the scene |
| UI | Checked (source) | One frame recipe, no border plus shadow on a surface, no nested cards or gradient text; transitions name their properties (no `transition: all`); press feedback 0.96 | Motion feel at runtime |

### Findings and fixes

| Severity | Where | Finding | Fix | Recheck |
| --- | --- | --- | --- | --- |
| Medium | `src/main.ts:239` | Quest chips had an `aria-label` that did not contain the visible text in order (voice control users could not say what they see) | Removed the label; the visible number and dog count are followed by a `.sr-only` quest name | Typecheck and build pass; not checked with assistive technology |
| Medium | `src/main.ts:256` | Quest names from level files went into the page through `innerHTML`; a contributed level could inject markup | Built with `textContent` and `replaceChildren` | Source reviewed |
| Medium | `src/main.ts:268` | While paused, HUD buttons behind the modal dialog stayed in the tab order | HUD is `inert` while paused | Source reviewed |
| Medium | `src/style.css:333` | On short landscape phones the menu panel could push Start below the fold | Tighter panel, controls line hidden, smaller stick and minimap under 540px tall | Not rendered |
| Low | `src/main.ts:565` | After using the in-game Sound button, Space activated that button instead of jumping | Focus returns to the game after the toggle during play | Source reviewed |
| Low | `src/main.ts:699` | The menu camera orbits the park endlessly, also under reduced motion | Orbit holds still when `prefers-reduced-motion: reduce` | Source reviewed |
| Low (open) | `src/main.ts` camera | The follow camera does not avoid props, so a dog house can hide the player for a moment (seen in a software render of the real scene) | Not fixed in this run | Open |

## Completion

**Incomplete for the stated scope.** The build, typecheck, level validation, game logic simulation and
cover image are done and pass as recorded above. Every rendered check (the design probe, viewing the
first screen at 390 wide, console and resource errors, real clicks and touches, measured contrast,
frame rate) could not run because no browser starts on this machine. They remain to be done on a
machine where Chromium runs: `npm run build`, then the probe and a play-through of the export.
