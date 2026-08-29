# Crossword Adventure — build specification

Everything needed to rebuild this game from scratch without reading the original
Java. It is a port of `../JAVAPuzzGame` (Java Swing, `Main.java` → `GamePanel`),
which was itself titled "Crossword Adventure".

Three things in this port have no counterpart in the Java and are called out
where they appear: **tile collision**, the **question mechanic**, and the
**painted tile art**.

---

## 1. What the game is

**A crossword-reveal maze.** A 50×50 tile world has ~39 words baked into it as
letter tiles. **All 284 letter cells start hidden underneath "gate" objects**
drawn on top of them. Walking into a gate asks you a clue for the word beneath
it; answer correctly and that word's tiles unlock, then walking each one clears
it and reveals the letter.

A further 19 gates sit on non-letter cells, linking the lettered runs into one
continuous route. (In the Java these are marked `//sumpay` — Cebuano for
"connection".) 302 gates + 1 pickup = **303 objects**, and every letter cell is
covered by exactly one of them.

There are no enemies. Progress runs through three stages: finish every word of
one and the sealed door onward opens.

Each open question now runs against a **per-region countdown** — see
§10 for the full timed-quiz system (timer, lockout, inventory, Gift Boxes,
badges). This is a deliberate, later override of an earlier decision: this
section used to read "There are no enemies and no timer," and that was true
for the base game described above. Everything in §1-§9 is otherwise unchanged
by it.

### The corridor is the map

**Only 320 of the 2500 tiles can be walked on**: the 303 gate/letter cells, the
three spawn tiles, and 14 tiles carved to join the regions. Everything else —
wall, rock, ash, grass, crystal, lava — blocks.

This is deliberate and load-bearing. The corridor is one tile wide, so gates are
the only way through it. If the surrounding ground were walkable the player
could stroll around a locked word and never answer its question, and the entire
question mechanic would be decorative. It also turns the map into a real maze:
GATEWAY (row 8, cols 3–9) and GAMEENGINE (row 8, cols 12–21) are separated by
wall at cols 10–11, so reaching GAMEENGINE means solving WIRELESS, then
LANGUAGE, then AGENDA and coming at it from below.

`npm run extract` and `npm run verify` both flood-fill the walkable region from
the stage 1 spawn and assert that every walkable tile, all 303 gates and all 41
answerable words are reachable. **If you edit the terrain, that assertion is what stops you from
walling off part of the puzzle.**

### The question mechanic

```
touch a gate:
  if the tile is unlocked        -> delete it, reveal the letter
  else                           -> hold the player still, open that word's question

answer correctly                 -> mark the word SOLVED (its tiles do not vanish)
walk the solved tiles            -> they clear one at a time, as before
```

Solving and uncovering are deliberately **two separate steps**. Answering only
unlocks; the tiles still disappear one per touch as the player walks them, which
preserves the original's feel of eating through the gates. The HUD tracks both.

A tile is unlocked when **any** word covering it is solved. Crossing letters are
shared on purpose: solving STRING opens the G at (3,8) that GATEWAY also runs
through, exactly as a crossword grid behaves — but GATEWAY stays locked until it
is answered in its own right.

### Hints

The modal shows the answer as crossword blanks. A letter appears there from
either of two sources:

1. **Its tile is already uncovered on the map.** That letter is painted on the
   ground in front of the player, so withholding it would be theatre — and
   surfacing it is what makes crossings pay off. Free, and the main reason to
   explore before answering. Walking STRING gives GATEWAY its `G` for nothing.
2. **The player spent a hint**, which fills the leftmost remaining blank.

`hintBudget(length)` is `max(1, floor(length / 3))` — SEAL 1, STRING 2,
GAMEENGINE 3, ACCESSMODIFIER 4. Deliberately under half the word: a hint should
narrow the field, not hand over the answer. `verify` asserts that bound holds
for all 41.

Hints are **available the moment the question opens**, not unlocked by failing.
Gating help behind three wrong guesses punishes a player for not knowing, which
is the situation help exists for. The cost is instead a visible `Hints used`
counter in the HUD for the rest of the run. Budgets are per word and persist if
the player walks away and returns; `reset()` clears them.

The engine sends only `pattern` — the known letters and nulls — never the answer.

**Not every gate is question-gated.** Of the 303:

| Gates | Behaviour |
| ----- | --------- |
| 269   | Covered by a curated word — locked until that word is answered |
| 34    | Covered by no answerable word — free, clear on touch |

Those 34 are what chain one word to the next: 19 belong to no word at all, and
15 belong only to accidental cross-reads. Without the free-connector rule they
would be permanently impassable and the map would be cut into islands.
`npm run verify` asserts the 269/34 split.

### What happened to the Java's access mechanic

The original had one `Obj_EmptyTile` named `"Access"` at tile **(3, 3)** —
directly below spawn, on the **S of STRING** — which granted 9999 charges, one
spent per gate cleared. Questions replace it entirely: `Player` has no `access`
field. The object still exists so the starting tile is identifiable, but it
behaves as an ordinary gate covering STRING's first letter, which makes the
player's first step down open the first question.

### Stages, and the doors between them

| Stage | Name              | Region               | Scenery           | Words | Spawn    |
| ----- | ----------------- | -------------------- | ----------------- | ----- | -------- |
| 1     | The Crystal Vault | cols 0–24, rows 0–25 | rock + crystal    | 16    | (3, 2)   |
| 2     | The Ember Wastes  | cols 25–49, rows 0–25| ash + lava        | 14    | (26, 9)  |
| 3     | The Overgrowth    | all cols, rows 26–49 | grass             | 11    | (12, 30) |

The Java left these as three disconnected islands of corridor. This port
**carves passages between them**, defined by `LINKS` in the extract script:

| Link | Carved tiles | Door | Opens when |
| ---- | ------------ | ---- | ---------- |
| 1 → 2 | row 9, cols 22–25 | (22, 9) | all 16 words of stage 1 solved |
| 2 → 3 | col 30, rows 23–32 | (30, 23) | all 14 words of stage 2 solved |

Endpoints are the closest existing walkable pair across each boundary —
(21,9)→(26,9) is a gap of 4, (30,22)→(31,32) a gap of 10. The whole walkable set
is now **one component reachable on foot from the stage 1 spawn**, which the
extract script and `verify` both assert.

Doors are `GameObject`s with `kind: "door"`, not terrain, so they gate *when* the
player may pass, never whether a route exists. **`onTouch` must test for doors
before the `isUnlocked` check** — a door stands on carved floor that belongs to
no word, so the free-connector rule would otherwise wave the player straight
through.

A door is removed the instant the last word of its region is solved, rather than
waiting for the player to walk back and push on it — finishing a stage is the
reward, and the walk to the passage should not be a second errand. Region 3 has
no door beyond it, so completing it is announced separately via the `finished`
flag; without that, finishing the game would pass in silence.

The stage buttons are a progress readout, not a level select: a sealed stage
cannot be warped into (`warpTo` returns false), so the buttons are a convenience
for revisiting rather than a way to skip ahead.

### Score and streak

`100` per word, `+50` for a clean solve (no wrong guesses, no hints), `+25` per
consecutive clean solve beyond the first, `-20` per wrong guess, `-40` per hint,
floored at `10`. A wrong answer or a hinted solve resets the streak. This exists
to give hints a real price and to make a run of confident answers feel like
something; it has no effect on progression.

### Minimap

Drawn onto the **game canvas**, not as a React component — the player dot moves
every tick and pushing that through a snapshot would re-render React 60 times a
second. Toggled with `M`. Anchored to the top-right of the viewport, so it
follows the canvas as it resizes. Cells are coloured by state: cleared path, answered-but-unwalked,
still sealed, and doors in red.

---

## 2. Constants

Do not change these — they define the feel.

| Constant           | Value                     | Note                                    |
| ------------------ | ------------------------- | --------------------------------------- |
| `ORIGINAL_TILE_SIZE` | 16                      | source art size                          |
| `SCALE`            | 3                         |                                          |
| `TILE_SIZE`        | 48                        | `16 × 3`                                 |
| `SCREEN_COLS/ROWS` | 16 × 12                   | the Java's viewport; now only a fallback |
| `SCREEN_WIDTH/HEIGHT` | 768 × 576              | fallback before the canvas is measured   |
| `MIN/MAX_VIEW_WIDTH`  | 11 / 30 tiles          | how far the viewport may grow            |
| `MIN/MAX_VIEW_HEIGHT` | 8 / 20 tiles           |                                          |
| `WORLD_COLS/ROWS`  | 50 × 50                   |                                          |
| `PLAYER_SPEED`     | 4                         | **pixels per tick**, not per second      |
| `TICK_MS`          | 1000 / 60                 |                                          |
| `HITBOX`           | `{x:8, y:16, w:32, h:32}` | offset from the player's world position  |
| `CORNER_ASSIST`    | 24                        | half a tile; see §6                      |
| `SPRITE_FRAME_TICKS` | 11                      | Java: `if (spriteCounter > 10)`          |

**The world scrolls, the player mostly stays put.** Screen position of anything
is `world - camera`, where the camera tries to centre the player and is then
**clamped to the map**:

```
camX = clamp(playerWorld.x - viewW/2 + TILE/2, 0, WORLD_WIDTH  - viewW)
camY = clamp(playerWorld.y - viewH/2 + TILE/2, 0, WORLD_HEIGHT - viewH)
```

The Java pinned the player to the exact screen centre and let everything past
the map edge render black. At its fixed 16×12 viewport that was a thin border;
at the sizes this port can now reach it is a third of the screen, because the
player spawns three tiles from the north-west corner. Clamping trades "player
always centred" for "no void on screen". Because of it the **player sprite must
be drawn from its world position**, not from a fixed centre.

---

## 3. The fixed timestep — the one thing you must not get wrong

The Java pins its loop to 60 FPS with `Thread.sleep`, so `PLAYER_SPEED = 4` means
4 pixels **per tick**. Driving `update()` straight off `requestAnimationFrame`
makes the game run at double speed on a 120 Hz display. Use an accumulator:

```ts
let acc = 0, last = performance.now();
const frame = (now: number) => {
  raf = requestAnimationFrame(frame);
  acc += Math.min(now - last, 250); // clamp: a backgrounded tab must not replay minutes
  last = now;
  while (acc >= TICK_MS) { if (!suspended) update(); acc -= TICK_MS; }
  render(ctx);
};
```

Render every animation frame; update only on whole ticks.

---

## 4. The map

One file, one character per tile: `src/game/data/terrain.ts`.

```
.        floor -- walkable
A-Z      a crossword letter -- walkable, drawn once uncovered
#        stone wall
,        cave rock      (region 1)
^        scorched ash   (region 2)
;        grass          (region 3)
*        crystal
~        lava
```

Only `.` and letters are walkable; `WALKABLE` in `terrain.ts` is the single
source of truth and `isWalkable()` reports out-of-bounds as blocked, which is
also what keeps the player inside the world.

The grid is legible enough to edit by hand — you can read the crossword straight
out of it:

```
"#,#GATEWAY##GAMEENGINE#,#^^A^^ALARMING^##^^^^^#~~~",
```

To carve a passage, change a scenery character to `.`; to wall one off, do the
reverse. Every row must stay exactly 50 characters — `parseTerrain()` throws
otherwise. **Re-run `npm run verify` after any edit**: it re-checks that the
whole crossword is still reachable on foot.

Adding a tile kind is three steps: a character in `TERRAIN_CHARS`, a decision
about `WALKABLE`, and a painter in `paint.ts`.

---

## 5. Rendering

Draw order is **tiles → objects → player**. Objects sit on top of the letter
tiles; that layering *is* the game's central mechanic.

- `ctx.imageSmoothingEnabled = false`, re-applied after every resize —
  assigning `canvas.width` resets all context state, including the DPR
  transform.
- CSS sets `image-rendering: pixelated` and nothing else. **Do not give the
  canvas a width or an aspect-ratio**; it would fight the engine and reintroduce
  the fractional scaling the design exists to avoid.
- Cull to the visible window — 200–500 of the 2500 tiles, depending on size.
- With the camera clamped, off-map black is only visible if the viewport is ever
  allowed to exceed the world (2400px); `MAX_VIEW_*` keeps it well under.

### The viewport is responsive

`resize(cssWidth, cssHeight)` rebuilds the backing buffer so that **one world
pixel is one CSS pixel**. A bigger window shows more of the map rather than a
blown-up picture of the same corner — which matters here, because the corridor
is one tile wide and a fixed 16×12 letterbox made the maze hard to read.

The order of operations matters:

1. Width picks the viewport: `w = clamp(cssWidth, MIN_VIEW_WIDTH, MAX_VIEW_WIDTH)`.
2. `scale = min(1, cssWidth / w)` — below 1 only when the box is narrower than
   the smallest sensible viewport, i.e. on a phone.
3. Height then fills what is left **at that scale**:
   `h = clamp(cssHeight / scale, MIN_VIEW_HEIGHT, MAX_VIEW_HEIGHT)`.

Step 3 is easy to get wrong. Clamping height against the raw `cssHeight` leaves a
band of empty box above and below the canvas on any screen where `scale < 1`,
which is exactly the wasted space this design set out to remove.

The buffer is `w × ratio` device pixels with `ctx.setTransform(ratio, …)`, and
tile art is rebuilt at `TILE_SIZE * ratio` so HiDPI screens rasterise natively
instead of upscaling 48px sources. `ratio` is capped at 2.

`GameCanvas` drives this from a `ResizeObserver` on `.game-stage`, whose height
is the CSS budget left after the page chrome.

### Tile art is painted, not loaded

The Java shipped 51 mismatched tile PNGs (31×30 up to 162×159, all squashed to
48×48). This port draws them in code instead — `src/game/paint.ts` renders every
kind into a small offscreen canvas once at startup, four deterministic variants
each, then blits them. Per-frame cost is the same as an image atlas.

That buys one coherent palette and, more importantly, lets the walkable
flagstone path be conspicuously brighter than every blocking tile — which
matters a great deal now that everything else blocks.

Gates use two slabs: a closed ring when locked, an open ring plus a warm slab
when unlocked. The shape carries the meaning as well as the colour, so the state
is readable without relying on hue alone.

`variantOf(col, row)` is a stable hash — variation must never be random per
frame or the speckles shimmer.

**The only images left are the eight warrior frames** in
`public/assets/warrior/`. Preload them before starting the loop: Java's
`ImageIO.read` is synchronous, the browser's is not. Letters are drawn as text,
so `buildTileArt()` must run after `document.fonts.ready` or they bake in with a
fallback face.

---

## 6. Input and collision

WASD in the original; this port adds arrow keys. Direction is resolved by a
**fixed priority — up beats down beats left beats right** — so there are no
diagonals, and holding W+D moves you up.

The player only moves, and the walk cycle only advances, while a key is held.
The frame flips every 11 ticks. Clear held keys on window `blur`.

**`InputController` must ignore key events originating in a text field.**
Movement keys are `preventDefault`ed, so without that check the question modal's
answer box silently drops every W, A, S, D and P the player types.

### Collision

Both checks test a **proposed** hitbox — the current one offset one step in the
facing direction — and neither moves the player. The player moves only if
neither terrain nor a solid object blocks.

Because objects are tile-aligned and exactly 48×48, both reduce to looking up
the 1–4 cells the proposed box overlaps (`floor(x/48) … floor((x+w-1)/48)`),
which is O(1). The Java scanned a 400-slot array every frame and returned `999`
for "no hit". **Resolve at most one object per tick**, matching the original.

### Cornering assist

The hitbox is 32px inside a 48px tile, so a perpendicular move only fits when
the *other* axis is within 8px of a tile boundary — **5 of the 12 positions** the
player can occupy at 4px per tick. In a one-tile corridor that means turning
fails most of the time and feels broken.

`Player.assistCorner` fixes it: when a move is blocked by terrain alone, and the
player is within `CORNER_ASSIST` of tile alignment, and the move *would* be legal
once aligned, it eases them toward the grid by one step instead. `npm run verify`
asserts all 12 offsets can turn.

It deliberately does not fire when an **object** blocks — being stopped by a gate
is the point.

### Four bugs in the Java, fixed here

1. **`CollisionChecker.java:18`** — `playerRightCol` was computed from
   `playerLeftWorldX`, so the right edge of the hitbox was never tested.
2. **`CollisionChecker.java:94, :105`** — the `left` and `right` cases offset
   `solidArea.y` instead of `.x`, so horizontal object collision tested the
   wrong axis entirely.
3. **No world-bounds check** — stepping off the 50×50 map indexed `mapTileNum`
   out of range, and since `GamePanel.run()` only catches `InterruptedException`
   the exception killed the game thread. `isWalkable` reports out-of-bounds as
   blocked, which handles it.
4. **`checkObject` returned the last intersecting index**, and `AssetSetter`
   writes 7 coordinates twice, so those squares needed two touches. Coordinates
   are deduped at generation time and the first hit is returned.

---

## 7. Data generation — never hand-transcribe

`AssetSetter.setObject()` is ~1200 lines of hand-written
`gp.obj[i] = new Obj_Gate(); gp.obj[i].worldX = N * gp.tileSize; …`. Parse it;
do not copy it by hand. `scripts/extract-data.mjs` does this and emits
`src/game/data/{terrain,objects,words,links}.ts`.

Run `npm run extract`. It asserts, and refuses to write anything if any fails:

```
map rows / cols                50 / 50
letter cells                   284
parsed object entries          310   (indices 0-312; 281, 282, 288 unassigned)
unique object coords           303
gates after dedupe             302
duplicate coords dropped         7   (7,12) (9,7) (17,10) (15,17) (37,11) (30,20) (27,41)
letters left uncovered           0   <- the premise of the game
objects per region        99/116/88
walkable cells                 320   <- 303 corridor + 3 spawns + 14 link tiles
stage doors                      2
links join the corridor at both ends
every walkable tile reachable from stage 1 spawn
```

Words are found by scanning for horizontal and vertical runs of ≥3 letter tiles.
That yields 46 runs; 41 are flagged `curated`. The other 5 are accidental
cross-reads formed where two intended words intersect — GALA, ETHNIC, SPIKE,
RANGE and REPTILES — and are excluded from the HUD. Two *curated* entries are
typos baked into the original map art — **IDHERITANCE** and **ABTRACTION** —
kept deliberately; the letters are what they are, and their clues accept both
spellings.

Clues are **authored, not generated** — `src/game/clues.ts`, keyed by a stable
word id (`TEXT@DIRcol,row`) rather than an array index, so re-running the
extractor cannot shuffle clues onto the wrong words. A word with no clue is
unanswerable and walls off part of the map, so `missingClues()` is checked at
engine startup and asserted by `npm run verify`.

The clues are **general knowledge at a high-school level**. Note the *answers*
are fixed by the map art — the letter tiles physically spell them — so a clue can
be reworded freely but the word it points to cannot change without redrawing the
crossword. Four (GAMEENGINE, ACCESSMODIFIER, SUBSTRING, CONST) are compounds or
abbreviations and are clued as word puzzles rather than definitions.

Answers are compared with case, spacing and punctuation stripped, so
`game engine`, `GameEngine` and `GAMEENGINE` all satisfy GAMEENGINE.

`ANSWER_KEY.md` is a generated spoiler reference — every clue with its answer,
grid position and hint budget. Regenerate with `npm run answer-key` after
editing `clues.ts`; never edit the key by hand.

---

## 8. Architecture

```
src/game/          plain TypeScript, no React imports anywhere
  constants.ts     the table in §2
  terrain.ts       TileKind, grid parsing, isWalkable -- the collision authority
  paint.ts         all tile/letter/gate art, drawn into offscreen canvases
  assets.ts        preloads the eight warrior PNGs
  objects.ts       Map<"col,row", GameObject>, built from data/objects.ts
  collision.ts     terrain + object checks, with the §6 fixes
  player.ts        movement, sprite cycle, cornering assist
  clues.ts         AUTHORED clue text, keyed by word id
  words.ts         WordTracker (uncovered cells) + PuzzleState (solved words)
  quiz.ts          QuizState: timer/lockout/inventory/badge rules -- see §10
  progress.ts      badge-tier persistence (localStorage), mirrors audio.ts
  levels.ts        the three regions and their spawns
  input.ts         keyboard + touch -> {up,down,left,right}
  engine.ts        GameEngine: fixed-timestep loop, render, gating, snapshots
  data/            GENERATED -- do not edit by hand
src/components/    React: GameCanvas (owns the engine), QuestionModal, Hud,
                   StageCleared, BadgeCase, LevelSelect, TouchControls
src/app/           page.tsx renders <GameCanvas/>
```

**The engine is framework-free.** React owns no per-frame state; `GameEngine`
pushes a `GameSnapshot` to a callback **only when something changes** — never per
frame, or React re-renders 60 times a second.

`GameCanvas` constructs a fresh engine per mount and calls `engine.stop()` on
cleanup. React StrictMode double-mounts in development, and two live rAF loops
would run the game at double speed. `stop()` must cancel the rAF **and** detach
the input listeners; `start()` must bail if it was stopped while awaiting assets.

`Player` deliberately does not decide whether a gate may be cleared — it calls a
`TouchHandler` and removes the object only if that returns true. The rule needs
`PuzzleState`, which the engine owns.

While a question is open the simulation is **suspended** — the tick loop skips
`player.update` but rendering continues. `togglePause` is ignored in that state;
Escape belongs to the modal.

The snapshot **withholds unsolved answers**: `WordStatus.text` is null until the
word is solved or found, and the prompt carries only the clue, a letter count
and the partially-filled `pattern`.

`GameSnapshot.revealSeq` is a monotonic counter that never resets, so the UI can
distinguish consecutive finds even when the text repeats — EXECUTE and INTERFACE
each appear twice.

---

## 9. Verification

```bash
npm run extract     # regenerates data, asserts the §7 totals
npm run verify      # headless gameplay: rules run in Node, no canvas needed
npm run typecheck
npm run lint
npm run build       # static export to out/
```

`scripts/verify-gameplay.ts` exercises the rules directly — terrain walkability
per kind, the 320-cell walkable count, spawns matching `levels.ts`, **every word
reachable on foot**, the 269/34 gate split, answer normalisation and the two
misspelled words, **solving not clearing tiles**, tiles clearing one per tick
once walked, crossing letters unlocking while the crossing word stays locked,
hint budgets and the free crossing-letter reveal, walls stopping the player, all
12 sub-tile offsets cornering, both collision-bug fixes, and the 11-tick sprite
cycle.

Manual smoke test: hold `S` at spawn. You are stopped immediately and asked
*"A thin cord of twisted fibre, used for tying up parcels."* Answer `string` —
the modal closes, the HUD reads **Solved 1/41** but **Gates 0/303**, and the
column below you switches to the open-ring slab. Hold `S` again and those six
tiles clear one at a time, spelling `S T R I N G` on bright flagstone. Keep
walking east and GATEWAY asks its own question; past its Y you hit a wall,
because GAMEENGINE has to be reached the long way round.

---

## 10. Timed quiz maps, inventory and badges

Layered on top of everything above without changing any of it: the same
questions, the same accept lists, the same score/streak formula. Difficulty
changes **only** via how long you get to answer.

### The countdown

Each region has its own fixed duration, opened the instant its question does
(`GameEngine.onTouch`, same place `pending` gets set):

| Region | Name | Countdown |
| ------ | ---- | --------- |
| 1 | The Crystal Vault | 30s |
| 2 | The Ember Wastes | 20s |
| 3 | The Overgrowth | 10s |

**The clock is simulation time, never `Date.now()`.** `GameEngine` keeps a
`simTimeMs` accumulator advanced by exactly `TICK_MS` per fixed-timestep tick
(`tick()`, the same method `frame()`'s accumulator loop calls every real
frame) — the same clock source cornering and collision already rely on for
determinism. `QuizState` (quiz.ts) stores every deadline as an absolute mark
on that clock, never a wall-clock timestamp, which is what lets
`scripts/verify-gameplay.ts` drive a timeout and a full lockout deterministically
by calling `GameEngine.advanceTicks(n)` — a seam that just runs `tick()` `n`
times without `requestAnimationFrame` or a real delay — instead of sleeping
for real seconds.

For on-screen display, `GameEngine.getQuestionRemainingMs()` and
`getLockoutRemainingMs()` are plain reads (never pushed, never touch `dirty`)
that `QuestionModal` polls on its own `requestAnimationFrame` loop. The
engine's own `tick()` independently checks the same deadlines every tick to
decide when to actually fire timeout/lockout logic and push a real snapshot.
Never poll a snapshot field for the countdown number — there isn't one, on
purpose, or the engine would be pushing 60 snapshots a second just to update
a clock face.

### Timeout: full lockout

When a question's countdown reaches zero (`checkQuestionTimeout`, called from
`tick()` before movement each tick):

1. It counts as a wrong answer: `attempts++`, streak reset — the exact same
   effect a rejected submission has. There is no separate score penalty to
   apply at this moment either, for the same reason a wrong guess has none:
   the `-20 * attempts` term only bites when the word is finally solved.
2. The whole simulation freezes. `QuizState.enterLockout` starts a 60s
   lockout clock; `tick()`'s `suspended` check now also asks
   `quiz.lockoutRemainingMs(...) !== null`, so movement stops even though
   `pending` alone already would (a question is always open when a lockout
   starts). Every other question interaction — `answerQuestion`, `takeHint`,
   `dismissQuestion`, the three inventory `use*` methods, `warpTo` — refuses
   outright while locked out.
3. After 60s, `checkLockoutExpiry` lifts the lockout and calls
   `quiz.startTimer` again for the **same** `pending` index — it never
   changes, never gets skipped, never auto-fails the region. The player gets
   another full-length attempt at the identical question.

`QuestionModal` renders this as a blocking "Time's Up" overlay in place of
the answer form, driven by `getLockoutRemainingMs()` alone.

### Speed bonus

Answering correctly with **more than 50%** of that question's original time
budget still on the clock (`QuizState.qualifiesForSpeedBonus`, checked in
`answerQuestion` before the timer is cleared) offers a reward. The solve
itself completes immediately — score, streak, tile unlock, `checkStageCleared`
all happen right away — but `pending` is deliberately **not** cleared yet:
`speedBonusPending` goes true, and the question stays open on the just-solved
word with the answer form swapped for a two-button choice (+1 Hint vs. +1 Time
Boost). `chooseSpeedBonus(reward)` is what actually closes it. Every other
interaction with that question (`answerQuestion`, `dismissQuestion`, the
inventory `use*` methods) refuses while a choice is pending, same as during a
lockout.

### Inventory

Three pools, held in `QuizState` (engine instance state — zeroed by
`reset()`/Restart, not persisted across a reload, exactly like score/streak):

| Item | Activated via | Effect |
| ---- | -------------- | ------ |
| Hint | `useInventoryHint()` | Reveals the next hint letter through the same reveal mechanism as the built-in per-word hint (`patternFor` sums both pools), but from a separate `inventoryHintReveals` map and **no score penalty** — it was already paid for. The built-in per-word `hints` map, its `hintBudget()` cap, and its `-40`-per-hint score cost are completely untouched. |
| Time Boost | `useTimeBoost()` | `+5000ms` (`TIME_BOOST_MS`) to the open question's deadline. |
| Skip Token | `useSkipToken()` | `PuzzleState.forceSolve()` marks the word solved without checking the accept list. Scored like a hinted solve (no clean-solve/streak bonus) but is not a wrong answer, so it never breaks flawless. |

Every activation of any of the three increments one shared
`inventoryItemsUsed` counter — the number the Silver badge checks — regardless
of which pool it came from. **Earning** an item (a speed bonus choice or a
Gift Box) never touches that counter; only spending one does.

### Gift Box

The moment `checkStageCleared` removes the door out of region 1 or region 2
(never region 3 — `claimGift` explicitly refuses on the final stage's id),
`StageCleared` offers three choices; `GameEngine.claimGift(choice)` grants
exactly one: `+2` Hints, `+2` Time Boosts, or `+1` Skip Token
(`GIFT_BOX_HINTS`/`GIFT_BOX_TIME_BOOSTS`/`GIFT_BOX_SKIP_TOKENS`).

### Badges

On the existing `finished` flag (region 3 complete, or `checkArrival()` —
the separate debug-cheat mechanic's own check, which also sets `finished`
once the player reaches the princess tile; that cheat predates this feature
and is not otherwise documented in this spec), `GameEngine.finishRun()`
computes a tier from this playthrough and persists the best one ever seen:

- **Bronze (1)** — `finished === true`. Always at least this.
- **Silver (2)** — Bronze **and** `inventoryItemsUsed === 0` for the whole
  run. The built-in per-word hints are a separate system and do not count.
- **Gold (3)** — Bronze **and flawless**: an explicit boolean, set false the
  instant any wrong answer or timeout ever occurs (`QuizState.markWrong()`),
  never reset until `reset()`. Spending inventory items does not break it —
  the spec is specifically "no wrong/timed-out answers."

Silver and Gold are independent add-on conditions, not a strict ladder: the
tier awarded is the *highest* one whose condition holds
(`QuizState.badgeTier`), so a flawless run that also happened to spend
inventory is still Gold, not "Gold and Silver."

**A cheated finish never earns or persists a badge.** `finishRun()` returns
immediately under `this.cheat` — the cheat's arrival check can set `finished`
true with zero words solved and zero chances to ever answer wrong, so without
this guard every cheated run would trivially mint Gold.

The highest tier ever achieved persists in `localStorage` (`src/game/progress.ts`,
key `crossword-adventure:badge-tier`) following the exact pattern audio.ts
already uses for mute: SSR-safe `typeof window === "undefined"` guard,
try/catch for private-mode, and — the one rule specific to this value —
`recordBadgeTier` never lets a new result lower what is already stored.
`BadgeCase` (new component, opened from a toolbar button next to
Pause/Restart/Mute) shows all three tiers, locked or unlocked, purely from
that persisted number; it reads no engine state and suspends nothing, so it
is safe to open at any time, mid-run or from the title screen.

### What `npm run verify` proves here, and what it cannot

Headlessly: a region-1 timeout firing after the full 30s of simulated ticks,
the resulting lockout blocking every interaction (including movement, checked
by reading the player's world position — there is no public accessor for it,
only a whitebox test read) until it lifts and the same question reopens with
a fresh timer; the speed-bonus choice flow end to end; all three inventory
items being spent (with a real score/pattern check, not just the return
value); Gift Box grants; the badge-tier priority rules; and persistence never
downgrading a stored tier. This is done by driving the real `GameEngine`
directly — its constructor and every method exercised never touch the canvas
or `requestAnimationFrame`, only `start()`/`resize()`/`render()` do — advancing
time with `advanceTicks()` and writing straight into `engine.input.state`
instead of dispatching real key events.

**Not** exercised headlessly, because they are visual-only: the countdown
bar's color/pulse in its last 5 seconds, the "Time's Up" overlay's appearance,
the Gift Box and badge-tier screens' layout, and the Badge Case's
locked/unlocked visual treatment. Check those by hand in a browser.
