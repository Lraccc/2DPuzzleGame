# Crossword Adventure — build specification

Everything needed to rebuild this game from scratch without reading the original
Java. It is a port of `../JAVAPuzzGame` (Java Swing, `Main.java` → `GamePanel`),
which was itself titled "Crossword Adventure".

---

## 1. What the game is

**A crossword-reveal maze.** A 50×50 tile world has ~39 programming words baked
into it as letter tiles (STRING, GATEWAY, RECURRENCE, INHERITANCE,
ENCAPSULATION, CONSTRUCTOR…). **All 284 letter cells start hidden underneath
"gate" objects** drawn on top of them. The player walks into a gate, the gate is
deleted, and the letter beneath is revealed.

A further 19 gates sit on non-letter cells, linking the lettered runs into one
continuous walkable route. (In the Java these are marked `//sumpay` — Cebuano
for "connection".) 302 gates + 1 pickup = **303 objects**, and every letter cell
is covered by exactly one of them.

There are no enemies and no timer. The original had no win condition either —
you simply uncovered the map. This port adds the question mechanic below, plus
word tracking and a level warp.

### The question mechanic (this port only)

Walking into a gate asks you what is written underneath it.

```
touch a gate:
  if the tile is unlocked        -> delete it, reveal the letter
  else                           -> hold the player still, open that word's question

answer correctly                 -> mark the word SOLVED (its tiles do not vanish)
walk the solved tiles            -> they clear one at a time, as before
```

Solving and uncovering are deliberately **two separate steps**. Answering only
unlocks; the tiles still disappear one per touch as the player physically walks
them, which preserves the original game's feel of eating through the gates. The
HUD tracks both counts separately.

A tile is unlocked when **any** word covering it is solved. Crossing letters are
shared on purpose: solving STRING opens the G at (3,8) that GATEWAY also runs
through, exactly as a crossword grid behaves — but GATEWAY itself stays locked
until it is answered in its own right.

**Not every gate is question-gated.** Of the 303:

| Gates | Behaviour |
| ----- | --------- |
| 269   | Covered by a curated word — locked until that word is answered |
| 34    | Covered by no answerable word — free, clear on touch |

Those 34 are what chain one word to the next: 19 belong to no word at all (the
`//sumpay` connectors), and 15 belong only to accidental cross-reads. Without
the free-connector rule they would be permanently impassable and the map would
be cut into islands. `npm run verify` asserts the 269/34 split.

Nothing forces an order. No terrain tile is solid, so the player can walk around
any gate on open ground and approach any of the 41 questions directly — like
choosing which clue to do first in a crossword.

### What happened to the Java's access mechanic

The original had one `Obj_EmptyTile` named `"Access"` at tile **(3, 3)** —
directly below spawn, on the **S of STRING** — which granted 9999 charges, one
spent per gate cleared. Questions replace it entirely: `Player` no longer has an
`access` field. The object still exists and still uses `emptyTile.png`, so the
starting tile looks distinct, but it behaves as an ordinary gate covering
STRING's first letter. That makes the player's first step down open the first
question.

### Levels

The "three levels" are **three regions of one continuous map**. There are no
walls between them; you can walk from one to the next. Level select is a
teleport, nothing more.

| Level | Name             | Region              | Terrain tile ids | Objects | Spawn   |
| ----- | ---------------- | ------------------- | ---------------- | ------- | ------- |
| 1     | The Crystal Vault| cols 0–24, rows 0–25| 10–26            | 99      | (3, 2)  |
| 2     | The Ember Wastes | cols 25–49, rows 0–25| 27–31           | 116     | (26, 9) |
| 3     | The Overgrowth   | all cols, rows 26–49| 32–34            | 88      | (12, 30)|

Spawns for levels 2 and 3 are chosen by this port (the Java only ever spawns at
(3, 2)). Warping needs no special handling — every region's words are answerable
on arrival.

---

## 2. Constants

Do not change these — they define the feel.

| Constant           | Value                     | Note                                    |
| ------------------ | ------------------------- | --------------------------------------- |
| `ORIGINAL_TILE_SIZE` | 16                      | source art size                          |
| `SCALE`            | 3                         |                                          |
| `TILE_SIZE`        | 48                        | `16 × 3`                                 |
| `SCREEN_COLS/ROWS` | 16 × 12                   |                                          |
| `SCREEN_WIDTH/HEIGHT` | 768 × 576              | the canvas backing store                 |
| `WORLD_COLS/ROWS`  | 50 × 50                   |                                          |
| `WORLD_WIDTH/HEIGHT` | 2400 × 2400             |                                          |
| `PLAYER_SPEED`     | 4                         | **pixels per tick**, not per second      |
| `TICK_MS`          | 1000 / 60                 |                                          |
| `HITBOX`           | `{x:8, y:16, w:32, h:32}` | offset from the player's world position  |
| `PLAYER_SCREEN_X/Y`| 360, 264                  | `SCREEN/2 - TILE_SIZE/2`                 |
| `SPRITE_FRAME_TICKS` | 11                      | Java: `if (spriteCounter > 10)`          |

**The camera never moves the player.** The warrior is drawn at
(`PLAYER_SCREEN_X`, `PLAYER_SCREEN_Y`) every frame and the world scrolls beneath
them. Screen position of anything = `world - camera`, where
`camera = playerWorld - PLAYER_SCREEN`.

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
  while (acc >= TICK_MS) { if (!paused) update(); acc -= TICK_MS; }
  render(ctx);
};
```

Render every animation frame; update only on whole ticks.

---

## 4. Rendering

Draw order is **tiles → objects → player**. Objects sit on top of the letter
tiles; that layering *is* the game's central mechanic.

- `<canvas width=768 height=576>`, and `ctx.imageSmoothingEnabled = false`.
- CSS: `image-rendering: pixelated; width: 100%; max-width: 768px; aspect-ratio: 4/3`.
- Source PNGs are **not uniform** (31×30 up to 162×159); every one is drawn
  scaled to 48×48. Do not assume a sprite sheet — these are individual files.
- Cull to the visible window. Only tiles in
  `[floor(camX/48) … floor((camX+768)/48)]` × the same for rows need drawing;
  the other ~2300 are off screen.
- Anything outside the 50×50 map renders as black. This is correct and matches
  the original — at spawn you see black to the north and west.
- Unlocked-but-not-yet-walked gates get a warm translucent overlay drawn on top
  of the gate sprite, so after answering a question it is obvious at a glance
  which stretch of the maze just opened.

### Tile id → asset

Ids 10–34 are terrain, **35–60 are the letters A–Z** (`35 + (charCode - 65)`).

```
10 hole          11 Ground1.3     12 sample        13 ground1       14 Ground1.1
15 Ground1.4     16 Ground1.5     17 Ground1.6     18 empty         19 Ground1.7
20 Ground1.8     21 Crystal       22 Ground1.9     23 Ground1.10    24 Ground1.11
25 Ground1.12    26 Ground1.13    27 Ground1.14    28 Fire          29 Ground1.15
30 Ground1.16    31 Ground1.17    32 Ground1.18    33 Grass         34 Ground1.19
35..60 -> letters/A.png .. letters/Z.png
```

Assets live in `public/assets/{tiles,objects,warrior,letters}/` — 61 PNGs total,
copied verbatim from `../JAVAPuzzGame/res/` (`BrownLetter/` → `letters/`).
`objects/try.png` and `tiles/Ground1.2.png` exist in the Java project but are
never referenced; they are not copied.

**No terrain tile is solid.** Every `tile[n].collision = true` in the Java's
`TileManager` is commented out, so only objects block the player. `SOLID_TILE_IDS`
is deliberately an empty set — populating it is all that is needed to change
that, but doing so changes how the game feels.

### Asset loading

Java's `ImageIO.read` is synchronous, so the original builds its tile table
inline in a constructor. In the browser every PNG is a request: **preload all 61
into `HTMLImageElement`s and do not start the loop until they resolve**, or the
first frames draw nothing. This is the biggest structural difference in the port.

---

## 5. Input

WASD in the original; this port adds arrow keys. Direction is resolved by a
**fixed priority — up beats down beats left beats right** — so there are no
diagonals, and holding W+D moves you up. Preserve that: it is load-bearing for
how the maze plays.

The player only moves, and the walk cycle only advances, while a key is held.
The sprite frame flips between 1 and 2 every 11 ticks and resets to frame 1 when
idle. Clear held keys on window `blur`, or a key held while focus is lost latches
forever.

**`InputController` must ignore key events originating in a text field.**
Movement keys are `preventDefault`ed, so without that check the question modal's
answer box silently drops every W, A, S, D and P the player types. The same
check is why Escape inside the modal is handled by the modal itself.

---

## 6. Collision

Both checks test a **proposed** hitbox — the current hitbox offset one step in
the facing direction — and neither moves the player. The player moves only if
nothing blocked.

```
box = { x: worldX + 8, y: worldY + 16, w: 32, h: 32 }
up: box.y -= speed    down: box.y += speed
left: box.x -= speed  right: box.x += speed
```

Because objects are tile-aligned and exactly 48×48, both checks reduce to
looking up the 1–4 cells the proposed box overlaps
(`floor(x/48) … floor((x+w-1)/48)`), which is O(1). The Java instead scans a
400-slot array every frame and returns `999` for "no hit".

**Resolve at most one object per tick**, matching the original: `pickUpObject`
is called once with a single index even when the hitbox straddles two tiles.

### Four bugs in the Java, fixed here

1. **`CollisionChecker.java:18`** — `playerRightCol` was computed from
   `playerLeftWorldX`, so the right edge of the hitbox was never tested.
2. **`CollisionChecker.java:94, :105`** — the `left` and `right` cases offset
   `solidArea.y` instead of `.x`, so horizontal object collision tested the
   wrong axis entirely.
3. **No world-bounds check** — stepping off the 50×50 map indexed `mapTileNum`
   out of range, and since `GamePanel.run()` only catches `InterruptedException`
   the exception killed the game thread outright. Here, leaving the world is
   treated as a collision. Note the hitbox is inset from the sprite, so the
   player legitimately travels a few pixels past the tile grid before stopping;
   what must hold is that the *hitbox* never leaves the world.
4. **`checkObject` returned the last intersecting index**, and `AssetSetter`
   writes 7 coordinates twice, so those squares needed two touches. Coordinates
   are deduped at generation time and the first hit is returned.

---

## 7. Data generation — never hand-transcribe

`AssetSetter.setObject()` is ~1200 lines of hand-written
`gp.obj[i] = new Obj_Gate(); gp.obj[i].worldX = N * gp.tileSize; …`. Parse it;
do not copy it by hand. `scripts/extract-data.mjs` does this and emits
`src/game/data/{map,objects,words}.ts`.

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
```

Words are found by scanning `MAP` for horizontal and vertical runs of ≥3 letter
tiles. That yields 46 runs; 41 are flagged `curated`. The other 5 are accidental
cross-reads formed where two intended words intersect — GALA, ETHNIC, SPIKE,
RANGE and REPTILES — and are excluded from the HUD. Two *curated* entries are
typos baked into the original map art —
**IDHERITANCE** and **ABTRACTION** — and are kept deliberately; the letters are
what they are. Their clues describe the real terms and accept both spellings.

Clues themselves are **authored, not generated** — they live in
`src/game/clues.ts`, keyed by a stable word id (`TEXT@DIRcol,row`) rather than
an array index, so re-running the extractor cannot shuffle clues onto the wrong
words. A word with no clue is unanswerable and walls off part of the map, so
`missingClues()` is checked at engine startup and asserted by `npm run verify`.

Answers are compared with case, spacing and punctuation stripped, so
`game engine`, `GameEngine` and `GAMEENGINE` all satisfy GAMEENGINE.

---

## 8. Architecture

```
src/game/          plain TypeScript, no React imports anywhere
  constants.ts     the table in §2
  assets.ts        preloads 61 PNGs into an ImageBank
  tiles.ts         TILE_SRC, letter helpers, SOLID_TILE_IDS (empty)
  objects.ts       Map<"col,row", GameObject>, built from data/objects.ts
  collision.ts     checkTile / checkObject, with the §6 fixes
  player.ts        movement and sprite cycle; delegates "may I clear this?"
  clues.ts         AUTHORED clue text, keyed by word id
  words.ts         WordTracker (uncovered cells) + PuzzleState (solved words)
  levels.ts        the three regions and their spawns
  input.ts         keyboard + touch -> {up,down,left,right}
  engine.ts        GameEngine: fixed-timestep loop, render, gating, snapshots
  data/            GENERATED -- do not edit by hand
src/components/    React: GameCanvas (owns the engine), QuestionModal, Hud,
                   LevelSelect, TouchControls
src/app/           page.tsx renders <GameCanvas/>
```

`Player` deliberately does not decide whether a gate may be cleared — it calls a
`TouchHandler` and removes the object only if that returns true. The rule needs
`PuzzleState`, which the engine owns. In the Java this decision lived in
`Warrior.pickUpObject` alongside the access counter.

While a question is open the simulation is **suspended** — the tick loop skips
`player.update` but rendering continues, so the world stays visible behind the
modal. `togglePause` is ignored in that state; Escape belongs to the modal.

The snapshot **withholds unsolved answers**: `WordStatus.text` is null until the
word is solved or found, and the prompt carries only the clue and a letter
count. Answers are not sitting in the DOM for a curious player to read.

**The engine is framework-free.** React owns no per-frame state. `GameEngine`
pushes a `GameSnapshot` to a callback **only when something changes** (a word
found, access changed, pause toggled) — never per frame, or React re-renders 60
times a second.

`GameCanvas` constructs a fresh engine per mount and calls `engine.stop()` on
cleanup. React StrictMode double-mounts in development, and two live rAF loops
would run the game at double speed. `stop()` must cancel the rAF **and** detach
the input listeners; `start()` must bail if it was stopped while awaiting assets.

`GameSnapshot.revealSeq` is a monotonic counter that never resets, so the UI can
distinguish consecutive finds even when the text repeats — EXECUTE and INTERFACE
each appear twice in the map.

---

## 9. Verification

```bash
npm run extract     # regenerates data, asserts the §7 totals
npm run verify      # headless gameplay: rules run in Node, no canvas needed
npm run typecheck
npm run lint
npm run build       # static export to out/
```

`scripts/verify-gameplay.ts` exercises the rules directly — the 269/34 gate
split, every locked gate having a question, answer normalisation and the two
misspelled words, **solving not clearing tiles**, tiles clearing one per tick
once walked, crossing letters unlocking while the crossing word stays locked,
free connectors needing no answer, all four world edges stopping the player,
both collision-bug fixes, and the 11-tick sprite cycle. It is the fastest way to
know a change did not break the port.

Manual smoke test: hold `S` at spawn. You are stopped immediately and asked
*"A sequence of characters treated as a single value."* Answer `string` — the
modal closes, the HUD reads **Solved 1/41** but **Gates 0/303**, and the column
below you turns warm. Hold `S` again and those six tiles clear one at a time,
spelling `S T R I N G`. Keep walking east and GATEWAY asks its own question.
