# Pet Every Dog! design system

## Overview

A full-window browser game for all ages. The 3D park fills the screen and is the product; the
interface sits on top of it as small, solid, pixel-framed panels that read like a cream paper card with
a dark ink outline. The look is chunky pixel art: the WebGL scene renders at a low resolution
(roughly 280 rows) and is scaled up with `image-rendering: pixelated`, every model is a flat shaded
low-poly mesh made and painted in Blender (`tools/blender/build_models.py`), and sprites (hearts, coins, sparkles) are drawn pixel by pixel. UI chrome stays sparse
so the dogs carry the color. There is one light theme.

Hierarchy is the same on every screen: one heavy heading, one plain sentence, the main action as the
single pink button, then secondary actions as outlined or ghost buttons.

## Colors

Tokens live in `src/style.css` under `:root` (hex is the canonical notation).

| Token | Value | Job |
| --- | --- | --- |
| `--ink` | `#1f1a33` | Body text, pixel frame outline, selected quest chip background, toast background |
| `--ink-soft` | `#5b5470` | Secondary text: controls line, stat labels, result labels, quest details |
| `--paper` | `#fff7e6` | Panel and HUD stat background; text on `--ink` |
| `--paper-2` | `#ffe9c2` | Quest chips, secondary buttons, result tiles, title text shadow |
| `--accent` | `#c2185b` | The primary action (Start, Resume, Play again, Next quest, touch Pet) and the title |
| `--accent-hover` | `#a3134c` | Primary hover |
| `--on-accent` | `#ffffff` | Text on `--accent` |
| `--focus` | `#1a5fd0` | Keyboard focus outline |
| `--sky` | `#9fd8f5` | Page background behind the canvas; matches the scene sky and fog (`src/main.ts`) |
| `--warn` | `#b3261e` | Time stat background in the last 20 seconds, with white text |

Literal hover tint `#ffdca0` is used for chip and secondary-button hover. The scene palette (grass
`#5fa548`, sand `#e8d08f`, water `#3d8fd1`, heart pink `#ff5b8a`, coin gold `#ffd23f`) lives in
`src/pixel.ts` and `src/park.ts`; model paint lives in `tools/blender/build_models.py` and dog coats in
`src/breeds.json`. None of it is used for UI text. Contrast ratios computed from these hex
values (not measured on a render) are listed in `VALIDATION.md`.

## Typography

One family: the system UI stack `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`, no web
fonts. Weights: 400 body, 700 buttons and labels, 900 headings and numbers.

| Token | Size | Used for |
| --- | --- | --- |
| `--fs-sm` | 0.875rem | Controls line, stat labels, chip dog counts, result labels, quest details |
| `--fs-md` | 1rem | Buttons, stat values, quest picker label, toasts |
| `--fs-lg` | 1.25rem | Lede sentence, chip numbers, result values, the large Start button |
| `--fs-xl` | 2.25rem, 2.75rem from 720px wide | Title and dialog headings |

Headings use `text-wrap: balance`, ledes `text-wrap: pretty`. Numbers that change during play use
`font-variant-numeric: tabular-nums` so the HUD does not jitter. Title letter spacing is -0.02em; no
uppercase or tracked labels anywhere.

## Layout

Spacing steps: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px, `--space-5` 24px.

- Up to 480px wide the quest chips use a 54px minimum track, a 4px gap and 2px side padding, and the
  menu panel uses 16px side padding, so five quests share one row from 360px. More quests, or a
  narrower window, wrap to the next row.
- `.screen` is a fixed, full-window grid that centers one `.panel` (max 440px wide, 24px padding,
  32px from 720px). It scrolls internally only if a panel is taller than the window; the page itself
  never scrolls (`html, body { overflow: hidden }`, `body { position: fixed }`).
- `#hud` is pinned to the top: a wrapping row of stat tiles on the left, Sound and Pause on the right,
  and the minimap below on the right (96px, 128px from 720px wide). It ignores pointer events except
  on its controls, so drags on the park pass through.
- Touch controls (`#touch`) appear only on coarse pointers or after the first touch: the stick at
  bottom left (128px) and Pet (84px) and Jump (72px) at bottom right, inset by the safe areas. The
  toast moves up above them.
- Short landscape windows (max-height 540px) tighten panel padding and gaps, widen the menu panel,
  hide the controls line and shrink the stick and minimap so title, sentence and Start stay on screen.

## Elevation & Depth

Flat. Panels use one recipe, `--frame`: a 3px ink ring plus a hard 6px drop offset at 35% ink, all as
`box-shadow` with no border, which reads as a pixel sprite frame. Buttons and chips use inset 2px
rings; the primary button uses an inset bottom shade instead of a ring. Dialog screens (`#pause`,
`#over`) dim the park with `rgb(31 26 51 / 0.45)`. Stacking order: canvas, HUD, toast, touch controls,
dialogs.

## Shapes

`--radius` 4px on panels, buttons, chips, stat tiles and toasts, kept small to stay pixel-like.
Circles only for the touch stick, knob and round touch buttons. Icons are 8x8 pixel SVGs drawn with
`shape-rendering: crispEdges` (`.ico`).

## Components

| Component | Source | Use and states |
| --- | --- | --- |
| `.btn` | `src/style.css`, markup in `index.html` | Native `<button>`, min 44px tall. Variants: `.primary` (one per screen), default outlined, `.ghost`, `.big` (Start), `.icon-only` (44x44 with a visually hidden label), `.round` (touch). States: hover tint, `:active` scale 0.96, `:disabled` 55% opacity, `:focus-visible` 3px blue outline |
| Quest chip `.chip` | built in `renderLevelPicker()` in `src/main.ts` | One per entry of `levels/index.json`, in a `role="group"`. `aria-pressed="true"` marks the chosen quest (ink fill). Accessible name is the visible number and dog count followed by the quest name |
| Sound toggle `.mute` | `index.html`, `syncMute()` in `src/main.ts` | `aria-pressed` reflects muted; label reads Sound on or Sound off; the speaker wave hides when muted. Choice saved in `localStorage` |
| Stat tile `.stat` | `index.html` HUD list | Label (`.stat-k`) over value (`.stat-v`). `.low` turns the time tile red for the last 20 seconds |
| Touch buttons `.btn.round` | `#btn-pet`, `#btn-jump`, `onPress()` in `src/main.ts` | Act on press, so they work with a second finger while the stick is held, and on click from a keyboard, switch or screen reader |
| Toast `.toast` | `#toast`, `toast()` in `src/main.ts` | `role="status"`, polite live region for petting, task and hint messages |
| Dialog screen | `#pause`, `#over` in `index.html` | `role="dialog"`, `aria-modal`, focus moves to the first action; the HUD is `inert` while paused. On the end screen Next quest is the primary button when it shows, otherwise Play again |
| Results `.results` | `#over` | `<dl>` tiles for score, best, dogs, coins and tasks |
| Minimap | `#minimap`, `drawMinimap()` | Pixel canvas: white dots are dogs still waiting, yellow coins, pink the player |

## Do's and Don'ts

- Do keep one `.btn.primary` per screen; secondary actions are default or `.ghost`.
- Do take colors and sizes from the `:root` tokens; add a token rather than a new literal.
- Do keep every control at least 44px and give icon-only buttons a `.sr-only` label.
- Do put level names into the page with `textContent`; level files come from other contributors.
- Don't add a border to a `--frame` panel, nest panels, or use gradients on text.
- Don't add uppercase or letter-spaced labels, or a second font family.
- Don't let the page scroll during play; put any new overlay in a `.screen`.

Recipe for one more overlay (for example a help screen): add a `<section class="screen" role="dialog"
aria-modal="true" aria-labelledby="...">` with a `.panel`, an `.h2` heading, a `.lede` sentence and an
`.actions` column with one `.btn.primary`; show it from `setMode()` and move focus to its first button.
