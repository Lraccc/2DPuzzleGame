# Crossword Adventure — Game Documentation

A top-down 2D maze puzzle game for the browser, in which a crossword is buried
under the map and dug out by answering questions.

This document covers **what the game is**, **what it does**, and **what it was
built with**. Two companion documents go deeper:

| Document                             | Audience  | Contents                                                        |
| ------------------------------------ | --------- | --------------------------------------------------------------- |
| [README.md](README.md)               | Players   | How to install, play, and edit the map or clues                 |
| [AGENT_SPEC.md](AGENT_SPEC.md)       | Engineers | Full build specification — constants, algorithms, design reasoning |
| [ANSWER_KEY.md](ANSWER_KEY.md)       | Authors   | Generated spoiler reference — every clue with its answer         |

---

## 1. Game concept

### The premise

A 50×50 tile world has a crossword physically built into its floor: **425 tiles
are letters**, arranged into 66 intersecting words. None of them are visible at
the start. Every letter tile is covered by a stone **gate** drawn on top of it,
so the map begins as a blank maze of corridors.

Walking into a gate stops the player and asks a general-knowledge question about
the word hidden beneath it. Answer it and that word unlocks; walk its tiles and
the letters are revealed one at a time. The game is finished when all three
regions of the crossword have been read out of the ground.

There are no enemies, no timer, and no way to lose. The only obstacle is the
question.

### The core loop

```
walk the corridor
      ↓
bump a gate ─── locked? ──→ question opens, simulation suspends
      │                            ↓
      │                     answer correctly → word marked SOLVED, score awarded
      │                            ↓
      └─── unlocked? ────→ gate clears, letter revealed underneath
                                   ↓
                          crossing words inherit that letter as a free hint
                                   ↓
                    all words in the region solved → stage door opens
```

**Solving and uncovering are deliberately two separate steps.** Answering a
question only *unlocks* a word — the gates do not vanish on their own. The
player still has to walk each tile to clear it, which preserves the original
game's feel of eating a path through the map. The HUD tracks the two counts
separately: `Solved` and `Uncovered`.

### Why the corridor is one tile wide

Only **482 of the 2500 tiles are walkable** — the 457 gate cells, three spawn
tiles, 14 tiles carved to join the regions, and 8 ringing the princess's grove.
Wall, rock, ash, grass, crystal and lava all block.

This is the load-bearing design decision of the whole game. Because the corridor
is exactly one tile wide, gates cannot be side-stepped. If the surrounding
ground were walkable, a player could stroll around a locked word and never
answer its question, and the entire question mechanic would be decorative.

It also makes the map a genuine maze. GATEWAY and GREENHOUSE sit on the same
column separated by two wall tiles, so reaching GREENHOUSE means solving
WIRELESS, then LANGUAGE, then AGENDA, and approaching from the east.

### Crossings matter

A tile is unlocked when **any** word covering it is solved, exactly as a
crossword grid behaves. Solving STRING opens the `G` at (8,3) that GATEWAY also
runs through — but GATEWAY itself stays locked until it is answered in its own
right. Uncovered letters then appear for free in the blanks of any crossing
question, which is the reward for exploring before answering.

### The three stages

| Stage | Name              | Region                | Scenery        | Words | Spawn    |
| ----- | ----------------- | --------------------- | -------------- | ----- | -------- |
| 1     | The Crystal Vault | cols 0–25, rows 0–24  | rock + crystal | 18    | (2, 3)   |
| 2     | The Ember Wastes  | cols 0–25, rows 25–49 | ash + lava     | 29    | (9, 26)  |
| 3     | The Overgrowth    | cols 26–49, all rows  | grass          | 19    | (30, 12) |

The three regions are one continuous map joined by carved passages, each sealed
by a barred **door**. Solve every word in a region and its door is removed
immediately — finishing a stage is the reward, and the walk back to the passage
should not be a second errand. There is no skipping ahead: the stage buttons are
a progress readout that lets you revisit an opened region, not a level select.

---

## 2. Features

### Gameplay

- **457 objects over a 66-word crossword** — 456 gates plus the original's
  "Access" pickup, now behaving as an ordinary gate — with every letter cell
  covered exactly once. 410 are question-locked; 47 are free connectors that
  clear on touch and chain one word to the next.
- **Authored clues for a general 13-and-up audience.** Answers are fixed
  by the map art — the letter tiles physically spell them — so clues can be
  reworded but answers cannot change without redrawing the crossword.
- **Forgiving answer matching.** Case, spacing and punctuation are stripped, so
  `green house`, `GreenHouse` and `GREENHOUSE` all satisfy GREENHOUSE.
  Unlimited attempts, and "Walk away" leaves a question for later.
- **General-audience vocabulary, in three rounds.** The original map's
  programming-jargon answers (GAMEENGINE, ACCESSMODIFIER, ENCAPSULATION,
  SUBSTRING, CONST, two misspelled OOP terms, then COMPILE, EXECUTE (×2),
  MODULE, INTERFACE (×2), then PROXY, INFER and NULLIFY) were swapped for
  everyday words of the same length and crossing pattern — 17 answers in
  total — so no programming knowledge is needed to play.
- **25 words hand-added to fill previously-empty scenery**, across four
  passes — 13 spread across all three regions, then 6 more (CHOCOLATE, OUCH,
  RAINBOW, PENGUIN, GEM, ICE), 4 more (SUNSET, WINTER, FOREST, TIGER) and 2
  more (SIDE, DESERT), all three follow-ups specifically filling out the Ember
  Wastes' remaining empty tiles.
- **Three-stage progression** with sealed doors and a completion announcement
  for the final region.

### Hint system

- Every question shows the answer as **crossword blanks**.
- Letters fill in **free** when their tile has already been uncovered elsewhere
  on the map — the letter is painted on the ground in front of the player, so
  withholding it would be theatre.
- The **Hint** button buys the leftmost remaining blank.
- Budget is `max(1, floor(length / 3))` — SEAL 1, STRING 2, GREENHOUSE 3,
  UNDERSTANDABLE 4. Deliberately under half the word: a hint should narrow the
  field, not hand over the answer.
- Hints are available **the moment the question opens**, not unlocked by failing.
  Gating help behind three wrong guesses punishes a player for not knowing,
  which is the situation help exists for. The cost is a visible `Hints used`
  counter instead.
- Budgets are per word and persist across walk-aways.
- **The engine never sends the answer to the UI** — only the clue, a letter
  count, and the partially-filled pattern.

### Scoring

| Event                                    | Effect       |
| ---------------------------------------- | ------------ |
| Word solved                              | **+100**     |
| Clean solve (no wrong guesses, no hints) | **+50**      |
| Each consecutive clean solve beyond the first | **+25** each |
| Wrong guess                              | **−20**      |
| Hint spent                               | **−40**      |
| Minimum awarded per word                 | **10**       |

A wrong answer or a hinted solve resets the streak. Score gates nothing — it
exists to give hints a real price and to make a run of confident answers feel
like something.

### Presentation

- **Painted tile art.** No tile images are loaded. `paint.ts` renders every tile
  kind into offscreen canvases once at startup — four deterministic variants
  each — then blits them. This buys one coherent palette and lets the walkable
  flagstone path read as conspicuously brighter than every blocking tile, which
  matters when everything else blocks.
- **Gate state is shape, not just colour**: a closed ring when locked, an open
  ring plus a warm slab when unlocked, so the state is readable without relying
  on hue.
- **Responsive viewport.** The canvas maps one world pixel to one CSS pixel at
  every size, so a wider window shows *more of the map* rather than a magnified
  crop. The viewport grows between 11×8 and 30×20 tiles.
- **HiDPI rendering.** Tile art is rasterised at device resolution (capped at
  2×) rather than upscaling 48px sources.
- **Clamped camera.** The player is centred until the camera reaches a map edge,
  so off-map black is never on screen.
- **Toggleable minimap** (<kbd>M</kbd>), drawn onto the game canvas rather than
  as a React component, colour-coded by cell state: cleared path,
  answered-but-unwalked, still sealed, and doors in red.
- **Live HUD** — region name, score and streak, Solved / Uncovered / Gates /
  Hints-used counters, and per-region word chips in three states (hidden as
  `?????`, solved, uncovered).

### Controls and input

| Input                       | Action                       |
| --------------------------- | ---------------------------- |
| `W` `A` `S` `D` / arrow keys | Move                        |
| `M`                         | Toggle minimap               |
| `Esc` / `P`                 | Pause                        |
| On-screen d-pad             | Move (touch devices only)    |

- Direction resolves by **fixed priority** — up beats down beats left beats
  right — so there are no diagonals.
- **Key events originating in a text field are ignored.** Movement keys are
  `preventDefault`ed, so without this the answer box would silently drop every
  W, A, S and D the player types.
- Held keys are cleared on window `blur` so they cannot latch.
- The d-pad appears only on `(pointer: coarse)` devices.

### Engineering features

- **Fixed 60 Hz timestep** driven by a `requestAnimationFrame` accumulator.
  Movement is 4 pixels *per tick*, not per second — driving `update()` straight
  off rAF would run the game at double speed on a 120 Hz display. Accumulated
  time is clamped so a backgrounded tab does not replay minutes of simulation.
- **Cornering assist.** The 32px hitbox only fits a perpendicular turn from 5 of
  the 12 sub-tile positions, which in a one-tile corridor feels broken. When a
  move is blocked by *terrain alone* and the player is within half a tile of
  alignment, they are eased onto the grid instead of refused. It deliberately
  does **not** fire when an object blocks — being stopped by a gate is the point.
- **O(1) collision.** Objects are tile-aligned and exactly 48×48, so both
  terrain and object checks reduce to looking up the 1–4 cells the proposed
  hitbox overlaps. The original scanned a 400-slot array every frame.
- **Four collision bugs from the Java original are fixed** — an untested
  right-edge column, horizontal object collision offsetting the wrong axis, a
  missing world-bounds check that killed the game thread, and duplicated object
  coordinates that made seven squares need two touches.
- **React owns no per-frame state.** The engine pushes a `GameSnapshot` to a
  callback only when something changes, never per frame.
- **Reachability is proven, not assumed** — twice over. A plain flood fill
  asserts that every walkable tile, all 457 gates and all 66 words are
  reachable on foot; a second, door-aware flood fill (added after a density
  pass connected content through a link corridor on the far side of a sealed
  door — a bypass a plain flood fill can't see, since doors are objects, not
  terrain) checks that no route into a later region exists while its door is
  still sealed.

---

## 3. Development tools

### Stack

| Tool                   | Version  | Role                                                          |
| ---------------------- | -------- | ------------------------------------------------------------- |
| **Next.js**            | 16.3.0   | App shell, dev server, static export                          |
| **React**              | 19.2.8   | UI shell only — HUD, question modal, stage bar, d-pad         |
| **TypeScript**         | 5.x      | Whole codebase, engine included                               |
| **Tailwind CSS**       | 4.x      | UI styling, via `@tailwindcss/postcss`                        |
| **Canvas 2D API**      | —        | All game rendering; no game framework or engine library       |
| **ESLint**             | 9.x      | Linting, with `eslint-config-next`                            |
| **tsx**                | 4.x      | Runs the TypeScript tooling scripts under Node                |
| **Node.js**            | 20+      | Extraction and verification scripts                           |
| **Git**                | —        | Version control                                               |

**There are no game-engine or physics dependencies.** Runtime dependencies are
exactly three: `next`, `react`, `react-dom`. The game engine is hand-written
plain TypeScript.

### Scripts

| Command               | What it does                                                       |
| --------------------- | ------------------------------------------------------------------ |
| `npm run dev`         | Dev server at http://localhost:3000                                |
| `npm run build`       | Static export to `out/` — deployable to any static host            |
| `npm run verify`      | **Headless gameplay test** — runs the game rules in Node, no browser |
| `npm run extract`     | Regenerates map/object/word data from the Java source              |
| `npm run answer-key`  | Regenerates `ANSWER_KEY.md` — **spoilers**                         |
| `npm run typecheck`   | `tsc --noEmit`                                                     |
| `npm run lint`        | ESLint                                                             |

Serve a production export locally with `npx serve out`.

### The data pipeline

The original Java game defines its objects in ~1200 lines of hand-written
`AssetSetter.setObject()` calls. Those are **parsed, never hand-transcribed**.

```
../JAVAPuzzGame  ──  scripts/extract-data.mjs  ──→  src/game/data/{terrain,objects,words,links}.ts
```

`npm run extract` refuses to write anything unless every assertion passes
(these totals describe the map in the Java's own coordinate space, before the
transpose and before the hand edits described below):

```
map rows / cols                50 / 50
letter cells                   284
unique object coords           303
letters left uncovered           0   <- the premise of the game
objects per region        99/116/88
walkable cells                 320   <- 303 corridor + 3 spawns + 14 link tiles
stage doors                      2
every walkable tile reachable from stage 1 spawn
```

Words are found by scanning for horizontal and vertical runs of ≥3 letter tiles.
On the Java-derived map that yields 46 runs, of which 41 are flagged curated;
the other 5 are accidental cross-reads formed where two intended words
intersect (originally GALA, ETHNIC, SPIKE, RANGE, REPTILES) and are excluded
from the HUD — since they're never shown or clued, four now read as harmless
gibberish (ETHNIR, SPAKR, NANGE, EEPTILES) after the words crossing them were
renamed.

Clues live in `src/game/clues.ts` keyed by a **stable word id** (`TEXT@DIRcol,row`)
rather than an array index, so re-running the extractor cannot shuffle clues
onto the wrong words.

> ⚠️ `src/game/data/` is **generated**. Hand edits to the terrain grid are lost
> the next time `npm run extract` runs — **and today, that includes two
> deliberate hand edits an extract would undo**: 17 answers swapped for
> general-audience vocabulary (across three rounds), and 25 new words (across
> four passes) carved into scenery the Java never used (see AGENT_SPEC.md §1
> and §7 for the full list and rationale).
> Neither is derivable from the Java source, so unlike the map's row/column
> transpose (which extract-data.mjs *does* reproduce), re-running
> `npm run extract` would silently revert both. Until the Java project is
> back in reach and these are ported forward, treat `src/game/data/*.ts` as
> the source of truth and use `npm run verify` after any further edit.

### Verification

`scripts/verify-gameplay.ts` runs the actual game rules in Node with no canvas
and no browser. It exercises:

- terrain walkability per tile kind, and the 482-cell walkable count
- spawn positions matching `levels.ts`
- **every word reachable on foot** (flood fill from the stage 1 spawn), plus a
  door-aware flood fill proving no route into a region exists before its door
  opens
- the 410 / 47 question-gated vs free-connector split
- answer normalisation, including CANDY's British-English "sweets" alternate
- solving *not* clearing tiles, and tiles clearing one per tick once walked
- crossing letters unlocking while the crossing word stays locked
- hint budgets and the free crossing-letter reveal
- walls stopping the player, and all 12 sub-tile offsets successfully cornering
- both collision-bug fixes and the 11-tick sprite cycle

**Run `npm run verify` after any change to the map or the game rules.** It is
the assertion that stops a terrain edit from silently walling off part of the
puzzle.

### Project structure

```
src/game/            the engine — framework-free TypeScript, no React imports
  constants.ts       tile size, speed, hitbox, viewport bounds
  terrain.ts         tile kinds, grid parsing, isWalkable — the collision authority
  paint.ts           all tile/letter/gate art, drawn in code
  assets.ts          preloads the eight warrior sprite frames
  objects.ts         Map<"col,row", GameObject>
  collision.ts       terrain + object checks, with the four Java fixes
  player.ts          movement, sprite cycle, cornering assist
  clues.ts           the 66 authored clues
  words.ts           WordTracker (uncovered cells) + PuzzleState (solved words)
  levels.ts          the three regions and their spawns
  input.ts           keyboard + touch → {up,down,left,right}
  engine.ts          fixed-timestep loop, render, gating, snapshots
  data/              GENERATED by scripts/extract-data.mjs

src/components/      React shell
  GameCanvas.tsx     owns the engine, drives the ResizeObserver
  Hud.tsx            score, counters, per-region word chips
  QuestionModal.tsx  clue, blanks, answer box, hint button
  StageProgress.tsx  stage readout / revisit buttons
  StageCleared.tsx   stage completion banner
  TouchControls.tsx  on-screen d-pad

src/app/             page.tsx renders <GameCanvas/>
scripts/             extract-data.mjs, verify-gameplay.ts, answer-key.ts
public/assets/       the eight warrior sprite frames — the only images left
```

### Architectural rules

Four conventions that are easy to break by accident:

1. **`src/game/` must stay free of React imports.** The engine is
   framework-free; React owns no per-frame state.
2. **`src/game/data/` is generated.** Do not hand-edit it.
3. **The one-tile corridor is deliberate.** Widening it makes the question
   mechanic skippable.
4. **`onTouch` must handle `kind === "door"` before the unlocked check** — a
   door stands on carved floor belonging to no word, so the free-connector rule
   would otherwise wave the player straight through it.

---

## 4. Origin

Crossword Adventure is a browser port of `../JAVAPuzzGame`, a Java Swing game
(`Main.java` → `GamePanel`) of the same name.

Three things in this port have **no counterpart in the Java original**:

| Feature           | In the Java                                                                  |
| ----------------- | ---------------------------------------------------------------------------- |
| Tile collision    | None — every `collision = true` in `TileManager` is commented out            |
| The questions     | A single "Access" pickup granting 9999 gate-clearing charges                 |
| Painted tile art  | 51 mismatched PNGs, 31×30 up to 162×159, all squashed to 48×48               |

The Java also left the three regions as disconnected islands of corridor; this
port carves passages between them and seals each with a stage door, making the
whole walkable set one component reachable on foot from the stage 1 spawn.

Everything that defines the *feel* — tile size, 3× scale, 4px-per-tick speed,
the `(8,16,32,32)` hitbox, the 11-tick sprite cycle — is lifted directly from
the original so the port plays identically.
