# Levels

Every quest is one JSON file in `public/levels/<id>.json` (copied to `dist/levels/` by the build).
`public/levels/index.json` lists the quests in the order the first screen shows them:

```json
{ "levels": ["quest-1", "quest-2", "quest-3", "quest-4", "quest-5"] }
```

The first screen reads only that list. A listed level that fails the checks below is skipped (the
browser console names the problem); the others still load. Each round places the dogs at random, so
the same file plays differently every time.

## Fields

| Field | Type | Allowed | Meaning |
| --- | --- | --- | --- |
| `id` | string | 1 to 32 characters from `a-z`, `0-9`, `-`; must equal the file name without `.json` | Identifies the quest and its best score |
| `name` | string | 1 to 40 characters | Shown on the first screen and the end screen |
| `description` | string, optional | 0 to 120 characters | Short note for level authors; not shown in play |
| `dogs` | integer | 1 to 80, and no more than the listed `areas` can hold (see below) | Dogs to pet; petting all of them wins. The round always starts with exactly this many |
| `timeLimit` | integer | 30 to 900 seconds | Time before the round is lost |
| `spread` | number | 0.1 to 1 | How much of the park the dogs cover. Below 0.95 all dogs share one round patch with a radius of about `8 + 30 * spread` meters, picked at random and closer to the start for small values; it grows only if it has too few places. From 0.95 up the whole park is used and every allowed area gets dogs |
| `wanderRadius` | number | 0.5 to 4 meters | How far a free dog may move from where it was placed. The shipped quests use 0.54, a circle of about 10 square feet. Dogs on top of things stay put; dogs at a tunnel or dog house walk in and out within 0.52 meters of the doorway whatever this value is |
| `dogSpeed` | number | 0.5 to 2 | Walking and running speed of dogs, and how often they choose to run |
| `tapsToPet` | integer | 1 to 5 | Clicks, taps or E presses needed while close to a dog to pet it. The shipped quests use 3 |
| `coins` | integer | 0 to 60 | Coins placed around the dogs' part of the park. About one in four sits up high, so the player jumps or bounces for it |
| `areas` | array of strings, optional | Non-empty, no repeats, from `meadow`, `grove`, `pond`, `agility`, `trampoline`, `boardwalk`, `rest` | Limits where dogs may be placed. Leave it out to allow the whole park |

No other fields are allowed.

### How many dogs fit

Each area has a fixed set of dog places. The checks and the game's placement both read it from
`src/layout.js`, so an accepted level can always place all of its dogs.

| Area | Most dogs |
| --- | --- |
| `trampoline` | 43 |
| `pond`, `agility`, `rest`, `grove`, `boardwalk`, `meadow`, or `areas` left out | 80 (the overall limit) |

When `areas` lists several, their places add up. A level over the limit is refused, for example
`"dogs" is 80 but trampoline can hold at most 43`.

### Tasks and the payout cap

A task is completed each time every dog in one park area has been petted (only areas holding two or
more dogs count), plus one task for finishing the quest. A round pays 10 per coin and 50 per task and
may pay at most 1000, so the validator rejects a level where `coins * 10 + (areas + 1) * 50` could
exceed 1000. `areas` is the number of listed areas, or 7 when `areas` is left out, and never more than
`dogs`. With all seven areas, `coins` can be at most 60.

## Complete example

```json
{
  "id": "quest-3",
  "name": "Quest 3: Forty Friends",
  "description": "Forty dogs in one wide stretch of the park. Keep moving.",
  "dogs": 40,
  "timeLimit": 280,
  "spread": 0.55,
  "wanderRadius": 0.54,
  "dogSpeed": 1.2,
  "tapsToPet": 3,
  "coins": 40
}
```

A level that uses only the beach and the boardwalk:

```json
{
  "id": "beach-walk",
  "name": "Beach Walk",
  "dogs": 12,
  "timeLimit": 150,
  "spread": 0.6,
  "wanderRadius": 0.54,
  "dogSpeed": 1,
  "tapsToPet": 3,
  "coins": 25,
  "areas": ["pond", "boardwalk"]
}
```

## Checking a level

```sh
node tools/validate-level.mjs public/levels/quest-3.json   # prints ok, exit 0
node tools/validate-all.mjs                                 # checks index.json and every listed level
```

On a problem the validator prints the file and the reason, for example
`public/levels/x.json: "dogs" must be between 1 and 80, got 0`, and exits with 1. The game runs the
same checks from `src/levelRules.js`.
