/**
 * Headless smoke test for the game rules.
 *
 *   npm run verify
 *
 * The engine's rendering needs a canvas, but the rules -- movement, collision,
 * question gating, gate clearing, word tracking -- are pure and run fine in
 * Node. This exercises them directly, including the three collision bugs that
 * were fixed on the way over from the Java, which are otherwise easy to regress
 * without noticing.
 */
import {
  GIFT_BOX_HINTS,
  GIFT_BOX_SKIP_TOKENS,
  GIFT_BOX_TIME_BOOSTS,
  QUESTION_DURATION_MS,
  TICK_MS,
  TILE_SIZE,
  WORLD_COLS,
  WORLD_ROWS,
} from "../src/game/constants";
import { checkObject } from "../src/game/collision";
import { createObjects, keyOf, type GameObject } from "../src/game/objects";
import { GameEngine, CHEAT_CODE, type GameSnapshot } from "../src/game/engine";
import { Player } from "../src/game/player";
import {
  PUZZLES,
  PuzzleState,
  WordTracker,
  hintBudget,
  missingClues,
  wordId,
} from "../src/game/words";
import { QuizState } from "../src/game/quiz";
import { recordBadgeTier, recordBestTime, storedBadgeTier, storedBestTimeMs } from "../src/game/progress";
import { GATES, ACCESS } from "../src/game/data/objects";
import { DOORS } from "../src/game/data/links";
import { WORDS } from "../src/game/data/words";
import { LEVELS, PRINCESS_TILE } from "../src/game/levels";
import { isWalkable, tileAt } from "../src/game/terrain";
import type { InputState } from "../src/game/input";

const NONE: InputState = { up: false, down: false, left: false, right: false };
const held = (dir: keyof InputState): InputState => ({ ...NONE, [dir]: true });

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = Object.is(actual, expected);
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}: ${actual}${ok ? "" : ` (expected ${expected})`}`);
  if (!ok) failures++;
}
function assert(label: string, condition: boolean) {
  console.log(`  ${condition ? "ok  " : "FAIL"}  ${label}`);
  if (!condition) failures++;
}
/**
 * `check`'s `Object.is` is too strict for a millisecond total built by
 * summing `TICK_MS` (1000/60, not exact in binary floating point) tick by
 * tick: the same tick count can land a sliver off a value computed by a
 * single multiplication, purely from float rounding, with no bug involved.
 */
function checkMs(label: string, actual: number, expected: number) {
  const ok = Math.abs(actual - expected) < 0.01;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}: ${actual}${ok ? "" : ` (expected ~${expected})`}`);
  if (!ok) failures++;
}

interface World {
  player: Player;
  objects: Map<string, GameObject>;
  tracker: WordTracker;
  puzzles: PuzzleState;
  found: string[];
  /** Index into PUZZLES of the question the last touch raised, or null. */
  asked: number | null;
  touch: (obj: GameObject) => boolean;
}

/** Mirrors GameEngine.onTouch. */
function newWorld(col = 2, row = 3): World {
  const tracker = new WordTracker();
  const puzzles = new PuzzleState();
  const world: World = {
    player: new Player(col, row),
    objects: createObjects(),
    tracker,
    puzzles,
    found: [],
    asked: null,
    touch: (obj) => {
      if (puzzles.isUnlocked(obj.col, obj.row)) {
        for (const w of tracker.reveal(obj.col, obj.row)) world.found.push(w.text);
        return true;
      }
      const puzzle = puzzles.puzzleAt(obj.col, obj.row);
      world.asked = puzzle ? PUZZLES.indexOf(puzzle) : null;
      return false;
    },
  };
  return world;
}

function run(ticks: number, dir: keyof InputState | null, world: World) {
  const input = dir ? held(dir) : NONE;
  for (let i = 0; i < ticks; i++) {
    world.player.update(input, world.objects, world.touch);
  }
}

/**
 * Holds a direction until `done`, or gives up. Tick counts cannot be guessed:
 * every gate costs one extra tick, because the frame the player touches it they
 * are blocked and only the gate is removed.
 */
function walkUntil(
  world: World,
  dir: keyof InputState,
  done: (w: World) => boolean,
  maxTicks = 4000,
): boolean {
  const input = held(dir);
  for (let i = 0; i < maxTicks && !done(world); i++) {
    world.player.update(input, world.objects, world.touch);
  }
  return done(world);
}

const tileCol = (p: Player) => Math.floor(p.worldX / TILE_SIZE);
const tileRow = (p: Player) => Math.floor(p.worldY / TILE_SIZE);
const puzzleNamed = (id: string) => PUZZLES.findIndex((p) => p.id === id);

// --------------------------------------------------------------------------
console.log("\nsetup");
{
  const w = newWorld();
  check("objects placed (457 gates + 2 stage doors)", w.objects.size, 459);
  check("answerable words", PUZZLES.length, 66);
  check("words with no clue", missingClues().length, 0);
  check("player starts at tile (2,3)", `${tileCol(w.player)},${tileRow(w.player)}`, "2,3");
}

// --------------------------------------------------------------------------
console.log("\nevery gate is either answerable or a free connector");
{
  const puzzles = new PuzzleState();
  const all = [...GATES.map(([c, r]) => [c, r] as const), ACCESS];
  const locked = all.filter(([c, r]) => !puzzles.isUnlocked(c, r));
  const free = all.filter(([c, r]) => puzzles.isUnlocked(c, r));
  check("gates behind a question", locked.length, 410);
  check("free connector gates", free.length, 47);
  assert(
    "every locked gate has a question to open it",
    locked.every(([c, r]) => puzzles.puzzleAt(c, r) !== null),
  );
}

// --------------------------------------------------------------------------
console.log("\nlocked tiles stop the player and raise a question");
{
  const w = newWorld();
  const before = w.objects.size;
  run(60, "right", w);
  check("nothing cleared", w.objects.size, before);
  check("player pinned at spawn column", tileCol(w.player), 2);
  assert("a question was raised", w.asked !== null);
  check("it is STRING", PUZZLES[w.asked!].id, "STRING@H3,3");
  check("clue is present", PUZZLES[w.asked!].clue.length > 10, true);
}

// --------------------------------------------------------------------------
console.log("\nanswer checking");
{
  const p = new PuzzleState();
  const string = puzzleNamed("STRING@H3,3");
  assert("wrong answer rejected", !p.answer(string, "ARRAY"));
  assert("not solved after a wrong answer", !p.isSolved(string));
  assert("correct answer accepted", p.answer(string, "string"));
  assert("solved", p.isSolved(string));

  const gh = puzzleNamed("GREENHOUSE@V8,12");
  assert("spacing is ignored", new PuzzleState().answer(gh, "green house"));
  assert("run-together also works", new PuzzleState().answer(gh, "GREENHOUSE"));

  const ua = puzzleNamed("UNDERSTANDABLE@H29,14");
  assert("case and punctuation are ignored", new PuzzleState().answer(ua, "Understandable!"));

  // CANDY has a real accept-list alternate: British English "sweets".
  const candy = puzzleNamed("CANDY@H3,42");
  assert("map spelling CANDY accepted", new PuzzleState().answer(candy, "candy"));
  assert("British alternate SWEETS accepted", new PuzzleState().answer(candy, "sweets"));
}

// --------------------------------------------------------------------------
console.log("\nsolving unlocks but does NOT clear the tiles");
{
  const w = newWorld();
  run(60, "right", w); // raises the STRING question
  const before = w.objects.size;

  assert("STRING answered", w.puzzles.answer(puzzleNamed("STRING@H3,3"), "STRING"));
  check("no tiles cleared by answering alone", w.objects.size, before);
  assert("(3,3) still present", w.objects.has(keyOf(3, 3)));
  assert("(3,3) is now unlocked", w.puzzles.isUnlocked(3, 3));
  check("STRING not yet uncovered", w.found.includes("STRING"), false);

  // Only walking removes them, one tile at a time.
  run(1, "right", w);
  check("one tile cleared after one tick of walking", w.objects.size, before - 1);
  assert("(3,3) gone", !w.objects.has(keyOf(3, 3)));
  assert("(4,3) still there", w.objects.has(keyOf(4, 3)));

  assert("walked to column 8", walkUntil(w, "right", (x) => tileCol(x.player) === 8));
  assert("STRING now uncovered", w.found.includes("STRING"));
  for (let col = 3; col <= 8; col++) {
    assert(`gate at (${col},3) cleared`, !w.objects.has(keyOf(col, 3)));
  }
}

// --------------------------------------------------------------------------
console.log("\ncrossing letters, and the next word still asks");
{
  const w = newWorld();
  run(60, "right", w);
  w.puzzles.answer(puzzleNamed("STRING@H3,3"), "STRING");
  walkUntil(w, "right", (x) => tileCol(x.player) === 8);

  // (8,3) is the G of STRING and also the G of GATEWAY.
  const gateway = puzzleNamed("GATEWAY@V8,3");
  assert("GATEWAY is still locked", !w.puzzles.isSolved(gateway));
  assert("(8,4) is locked", !w.puzzles.isUnlocked(8, 4));

  w.asked = null;
  run(60, "down", w);
  check("blocked at row 3", tileRow(w.player), 3);
  assert("GATEWAY question raised", w.asked !== null);
  check("it is GATEWAY", PUZZLES[w.asked!].id, "GATEWAY@V8,3");

  w.puzzles.answer(gateway, "gateway");
  assert("walked south to row 9", walkUntil(w, "down", (x) => tileRow(x.player) >= 9));
  assert("GATEWAY uncovered", w.found.includes("GATEWAY"));
}

// --------------------------------------------------------------------------
console.log("\nfree connector tiles need no answer");
{
  // (20,34) belongs to no curated word -- one of the 19 pure connectors.
  const w = newWorld(21, 34);
  assert("connector is unlocked from the start", w.puzzles.isUnlocked(20, 34));
  assert("connector tile is present", w.objects.has(keyOf(20, 34)));
  w.asked = null;
  run(30, "left", w);
  assert("cleared without a question", !w.objects.has(keyOf(20, 34)));
  check("no question was raised", w.asked, null);
}

// --------------------------------------------------------------------------
console.log("\ncollision fixes (CollisionChecker.java bugs 1 and 2)");
{
  // These bugs are specifically in the left/right (X-axis) branches, so this
  // needs a horizontally-adjacent gate pair -- WIRELESS (row 7, cols 8-15)
  // rather than GATEWAY, which the transpose turned vertical.
  const objects = createObjects();
  const p = new Player(8, 7); // (9,7) holds a gate
  p.direction = "right";
  assert("gate to the right is detected", checkObject(p, objects).blocked);

  const p2 = new Player(10, 7); // (9,7) holds a gate
  p2.direction = "left";
  assert("gate to the left is detected", checkObject(p2, objects).blocked);

  const r = new Player(8, 7);
  for (let i = 0; i < 60; i++) r.update(held("right"), objects, () => false);
  check("blocked moving right", tileCol(r), 8);

  const l = new Player(10, 7);
  for (let i = 0; i < 60; i++) l.update(held("left"), objects, () => false);
  check("blocked moving left", tileCol(l), 10);
}

// --------------------------------------------------------------------------
console.log("\nterrain walkability");
{
  let walkable = 0;
  for (let row = 0; row < WORLD_ROWS; row++)
    for (let col = 0; col < WORLD_COLS; col++) if (isWalkable(col, row)) walkable++;
  // 457 corridor (incl. access) + 3 spawns + 14 joining the regions + 8 ringing
  // the princess = 482; 154 of the corridor cells were added across several
  // passes to broaden the puzzle beyond the original Java layout.
  check("walkable cells in the whole map", walkable, 482);

  assert("floor is walkable", isWalkable(9, 26) && tileAt(9, 26).kind === "floor");
  assert("letters are walkable", isWalkable(8, 3) && tileAt(8, 3).kind === "letter");
  assert("walls block", !isWalkable(8, 2) && tileAt(8, 2).kind === "wall");
  assert("rock blocks", !isWalkable(8, 1) && tileAt(8, 1).kind === "rock");
  assert("lava blocks", !isWalkable(8, 49) && tileAt(8, 49).kind === "lava");
  assert("off the map blocks", !isWalkable(-1, 0) && !isWalkable(WORLD_COLS, 0));

  // Drift guard: the extract script hardcodes these, levels.ts owns them.
  for (const level of LEVELS) {
    assert(
      `level ${level.id} spawn ${level.spawn.join(",")} is walkable`,
      isWalkable(level.spawn[0], level.spawn[1]),
    );
  }
}

// --------------------------------------------------------------------------
console.log("\nthe whole crossword is reachable on foot");
{
  // Flood fill the walkable region from each spawn. If a word's tiles are not
  // reachable, part of the puzzle cannot be played at all.
  const reached = new Set<string>();
  for (const level of LEVELS) {
    const stack = [keyOf(level.spawn[0], level.spawn[1])];
    reached.add(stack[0]);
    while (stack.length) {
      const [col, row] = stack.pop()!.split(",").map(Number);
      for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nb = keyOf(col + dc, row + dr);
        if (isWalkable(col + dc, row + dr) && !reached.has(nb)) {
          reached.add(nb);
          stack.push(nb);
        }
      }
    }
  }
  const allGates = [...GATES.map(([c, r]) => keyOf(c, r)), keyOf(ACCESS[0], ACCESS[1])];
  check("gates reachable from a spawn", allGates.filter((g) => reached.has(g)).length, 457);

  const unreachableWords = PUZZLES.filter((p) =>
    p.cells.some(([c, r]) => !reached.has(keyOf(c, r))),
  );
  check("answerable words that cannot be reached", unreachableWords.length, 0);
  if (unreachableWords.length) console.log(`        ${unreachableWords.map((p) => p.text).join(", ")}`);
}

// --------------------------------------------------------------------------
console.log("\nwalls stop the player");
{
  // Terrain only -- an empty object map stands in for "every gate cleared".
  const objects = new Map<string, GameObject>();
  // Col 8 is GATEWAY (rows 3-9), a wall at row 10, then GREENHOUSE (rows 12-21).
  // Clearing GATEWAY must not let the player walk straight into GREENHOUSE;
  // that stretch has to be reached the long way round, through other words.
  const p = new Player(8, 9);
  for (let i = 0; i < 120; i++) p.update(held("down"), objects, () => false);
  check("stopped by the wall at row 10", Math.floor(p.worldY / TILE_SIZE), 9);

  // And the map edge, which in the Java threw and killed the game thread.
  const edge = new Player(2, 3);
  for (let i = 0; i < 200; i++) edge.update(held("up"), objects, () => false);
  assert("cannot leave the map going north", edge.worldY >= 0);
}

// --------------------------------------------------------------------------
console.log("\ncornering assist");
{
  // The hitbox is bottom-heavy (HITBOX y:16,h:32 -- zero margin below, 16px
  // above), so it is not symmetric between vertical and horizontal turns.
  // This asserts the mechanic on a turn whose FINAL move is horizontal --
  // GATEWAY (col 8, rows 3-9) into WIRELESS (row 7, cols 8-15) -- matching
  // the axis this offset sweep was written against, the same as the original
  // STRING-into-GATEWAY turn before the transpose.
  const objects = new Map<string, GameObject>(); // no gates, just terrain
  const offsets = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44];
  let turned = 0;
  for (const offset of offsets) {
    const p = new Player(8, 7);
    p.worldY = 7 * TILE_SIZE - offset; // 0 = tile-aligned, 44 = almost a tile north
    const startX = p.worldX;
    for (let i = 0; i < 40; i++) p.update(held("right"), objects, () => false);
    if (p.worldX > startX) turned++;
  }
  check("sub-tile offsets that can still turn east", turned, offsets.length);
}

// --------------------------------------------------------------------------
console.log("\nstage doors and progression");
{
  const objects = createObjects();
  check("doors placed", [...objects.values()].filter((o) => o.kind === "door").length, 2);

  const door12 = objects.get(keyOf(DOORS[0].col, DOORS[0].row));
  assert("door 1->2 exists at its link tile", door12?.kind === "door");
  check("it gates region 1", door12?.fromLevel, 1);
  assert("its tile is walkable floor", isWalkable(DOORS[0].col, DOORS[0].row));

  // The door stands on carved floor belonging to no word, so a naive
  // "unlocked?" check would let the player walk straight through it.
  const puzzles = new PuzzleState();
  for (const d of DOORS) {
    assert(
      `door at ${d.col},${d.row} sits on a tile no word claims`,
      puzzles.puzzleAt(d.col, d.row) === null && puzzles.isUnlocked(d.col, d.row),
    );
  }

  // A sealed door must stop the player even with every gate around it gone.
  // The link this door sits on runs vertically (col 9, rows 22-25), so it's
  // approached from the row above, moving down.
  const bare = new Map<string, GameObject>();
  bare.set(keyOf(DOORS[0].col, DOORS[0].row), door12!);
  const p = new Player(DOORS[0].col, DOORS[0].row - 1);
  for (let i = 0; i < 80; i++) p.update(held("down"), bare, () => false);
  check("sealed door blocks", tileRow(p), DOORS[0].row - 1);

  // ...and lets them through once the engine consumes it.
  const open = new Map<string, GameObject>();
  const p2 = new Player(DOORS[0].col, DOORS[0].row - 1);
  for (let i = 0; i < 80; i++) p2.update(held("down"), open, () => true);
  assert("open passage lets the player through", tileRow(p2) > DOORS[0].row);
}

// --------------------------------------------------------------------------
console.log("\nfinishing a stage opens its door");
{
  // Mirrors GameEngine.isStageComplete / checkStageCleared.
  const puzzles = new PuzzleState();
  const objects = createObjects();
  const complete = (level: number) =>
    PUZZLES.every((p, i) => p.level !== level || puzzles.isSolved(i));
  const openDoors = () => {
    for (const [k, obj] of objects) {
      if (obj.kind === "door" && complete(obj.fromLevel!)) objects.delete(k);
    }
  };

  const region1 = PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === 1);
  check("region 1 words", region1.length, 18);

  // Solve all but one: the door must stay shut.
  for (const { p, i } of region1.slice(0, -1)) puzzles.answer(i, p.text);
  openDoors();
  assert("15 of 16 solved leaves the door sealed", !complete(1));
  assert("door still present", objects.has(keyOf(DOORS[0].col, DOORS[0].row)));
  assert("the next stage's door is untouched too", objects.has(keyOf(DOORS[1].col, DOORS[1].row)));

  // The last one opens it.
  const last = region1[region1.length - 1];
  puzzles.answer(last.i, last.p.text);
  openDoors();
  assert("all 16 solved completes the region", complete(1));
  assert("door 1->2 has opened", !objects.has(keyOf(DOORS[0].col, DOORS[0].row)));
  assert("door 2->3 is still sealed", objects.has(keyOf(DOORS[1].col, DOORS[1].row)));

  // And region 2 opens the second door independently.
  for (const { p, i } of PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === 2)) {
    puzzles.answer(i, p.text);
  }
  openDoors();
  assert("door 2->3 has opened", !objects.has(keyOf(DOORS[1].col, DOORS[1].row)));

  // The final region has no door, so the engine announces it separately.
  const region3 = PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === 3);
  assert("region 3 has no door beyond it", !DOORS.some((d) => d.fromLevel === 3));
  for (const { p, i } of region3) puzzles.answer(i, p.text);
  assert("region 3 can be completed", complete(3));
  check("every word solved", puzzles.solved.size, PUZZLES.length);
}

// --------------------------------------------------------------------------
console.log("\nthe three regions are one connected map");
{
  // Doors are objects, not terrain, so a terrain flood fill from the stage 1
  // spawn must now reach every walkable tile in all three regions.
  const start = keyOf(LEVELS[0].spawn[0], LEVELS[0].spawn[1]);
  const stack = [start];
  const reached = new Set(stack);
  while (stack.length) {
    const [col, row] = stack.pop()!.split(",").map(Number);
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nb = keyOf(col + dc, row + dr);
      if (isWalkable(col + dc, row + dr) && !reached.has(nb)) {
        reached.add(nb);
        stack.push(nb);
      }
    }
  }
  let walkable = 0;
  for (let row = 0; row < WORLD_ROWS; row++)
    for (let col = 0; col < WORLD_COLS; col++) if (isWalkable(col, row)) walkable++;
  check("walkable tiles", walkable, 482);
  check("reachable on foot from stage 1", reached.size, walkable);

  for (const level of LEVELS) {
    assert(
      `stage ${level.id} spawn is reachable by walking`,
      reached.has(keyOf(level.spawn[0], level.spawn[1])),
    );
  }
}

// --------------------------------------------------------------------------
console.log("\nno path around a sealed door (doors are objects, not terrain,");
console.log("so the plain flood fill above cannot see this class of bug)");
{
  // The flood fill above proves a route exists once every door is gone; it
  // says nothing about whether that route requires walking through a door
  // that is still sealed. Redo it treating every door tile as a wall -- this
  // is what a player actually has before solving anything.
  const doorKeys = new Set(DOORS.map((d) => keyOf(d.col, d.row)));
  const floodSealed = (spawn: readonly [number, number]) => {
    const start = keyOf(spawn[0], spawn[1]);
    const reached = new Set([start]);
    const stack = [start];
    while (stack.length) {
      const [col, row] = stack.pop()!.split(",").map(Number);
      for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nb = keyOf(col + dc, row + dr);
        if (doorKeys.has(nb)) continue;
        if (isWalkable(col + dc, row + dr) && !reached.has(nb)) {
          reached.add(nb);
          stack.push(nb);
        }
      }
    }
    return reached;
  };

  for (const level of LEVELS) {
    const sealed = floodSealed(level.spawn);
    const ownWords = PUZZLES.filter((p) => p.level === level.id);
    const stranded = ownWords.filter((p) => p.cells.some(([c, r]) => !sealed.has(keyOf(c, r))));
    check(`stage ${level.id}: every one of its own words reachable with doors sealed`, stranded.length, 0);
    if (stranded.length) console.log(`        ${stranded.map((p) => p.text).join(", ")}`);

    for (const other of LEVELS) {
      if (other.id === level.id) continue;
      assert(
        `stage ${level.id}, doors sealed: stage ${other.id}'s spawn is NOT reachable (no bypass)`,
        !sealed.has(keyOf(other.spawn[0], other.spawn[1])),
      );
    }
  }
}

// --------------------------------------------------------------------------
console.log("\nhints");
{
  // Mirrors GameEngine.patternFor: a letter shows if its tile is already
  // uncovered on the map, or if a hint has been spent on it.
  const patternFor = (
    puzzleIndex: number,
    objects: Map<string, GameObject>,
    hintsUsed: number,
  ) => {
    const puzzle = PUZZLES[puzzleIndex];
    let budget = hintsUsed;
    return puzzle.cells.map(([col, row], i) => {
      if (!objects.has(keyOf(col, row))) return puzzle.text[i];
      if (budget > 0) {
        budget--;
        return puzzle.text[i];
      }
      return null;
    });
  };
  const render = (p: (string | null)[]) => p.map((c) => c ?? "_").join("");

  check("budget is a third of the word, min 1: SEAL (4)", hintBudget(4), 1);
  check("STRING (6)", hintBudget(6), 2);
  check("GREENHOUSE (10)", hintBudget(10), 3);
  check("UNDERSTANDABLE (14)", hintBudget(14), 4);
  assert(
    "a hint never reveals half a word or more",
    PUZZLES.every((p) => hintBudget(p.text.length) < p.text.length / 2),
  );

  const string = puzzleNamed("STRING@H3,3");
  const fresh = createObjects();
  check("no hints: all blank", render(patternFor(string, fresh, 0)), "______");
  check("one hint fills the leftmost blank", render(patternFor(string, fresh, 1)), "S_____");
  check("two hints", render(patternFor(string, fresh, 2)), "ST____");

  // Crossing letters come free. GATEWAY shares its G at (8,3) with STRING, so
  // uncovering STRING must fill that square in for GATEWAY without a hint.
  const w = newWorld();
  run(60, "right", w);
  w.puzzles.answer(string, "STRING");
  walkUntil(w, "right", (x) => tileCol(x.player) === 8);
  const gateway = puzzleNamed("GATEWAY@V8,3");
  check(
    "GATEWAY inherits the G that STRING uncovered",
    render(patternFor(gateway, w.objects, 0)),
    "G______",
  );
  check(
    "a hint then fills the next blank, not the G again",
    render(patternFor(gateway, w.objects, 1)),
    "GA_____",
  );
}

// --------------------------------------------------------------------------
console.log("\nclue data integrity");
{
  const ids = new Set(PUZZLES.map((p) => p.id));
  check("word ids are unique", ids.size, PUZZLES.length);
  assert(
    "every curated word in the map has a puzzle",
    WORDS.filter((w) => w.curated).every((w) => ids.has(wordId(w))),
  );
  assert(
    "no clue accidentally contains its own answer",
    PUZZLES.every((p) => !p.clue.toUpperCase().includes(p.text)),
  );
}

// --------------------------------------------------------------------------
console.log("\nsprite animation");
{
  const w = newWorld();
  check("idle keeps frame 1", w.player.spriteNum, 1);
  run(10, "down", w);
  check("frame holds for 10 ticks", w.player.spriteNum, 1);
  run(1, "down", w);
  check("frame flips on tick 11", w.player.spriteNum, 2);
}

// --------------------------------------------------------------------------
// The cheat drops terrain and object collision. The map edge has to survive it:
// off the grid there is no tile to draw and the camera has nothing to clamp to.
console.log("\ncheat (ghost movement)");
{
  const w = newWorld();
  // Straight up out of the spawn is a wall.
  run(200, "up", w);
  const normalRow = tileRow(w.player);

  const g = newWorld();
  for (let i = 0; i < 200; i++) g.player.update(held("up"), g.objects, g.touch, true);
  assert("normal movement stops at the wall", normalRow > 0);
  check("ghost walks through terrain to the north edge", tileRow(g.player), 0);
  assert("ghost never leaves the map", g.player.worldY >= 0);

  const e = newWorld();
  for (let i = 0; i < 4000; i++) e.player.update(held("right"), e.objects, e.touch, true);
  check("ghost stops at the east edge", tileCol(e.player), WORLD_COLS - 1);
  assert("ghost stays inside the world", e.player.worldX <= (WORLD_COLS - 1) * TILE_SIZE);

  const s = newWorld();
  for (let i = 0; i < 4000; i++) s.player.update(held("down"), s.objects, s.touch, true);
  check("ghost reaches the south edge", tileRow(s.player), WORLD_ROWS - 1);

  // Gates are still consumed on the way past, so the map does not stay littered
  // with slabs the player has already walked through. The engine's cheat branch
  // of onTouch accepts everything, which is what `() => true` stands in for.
  const c = newWorld();
  const gate = [...c.objects.values()].find((o) => o.kind !== "door" && o.row > 0)!;
  const key = keyOf(gate.col, gate.row);
  c.player.placeAt(gate.col, gate.row - 1);
  for (let i = 0; i < 12; i++) c.player.update(held("down"), c.objects, () => true, true);
  assert("ghost consumes the gate it walks into", !c.objects.has(key));
  check(
    "ghost ends up standing on the gate's tile",
    `${tileCol(c.player)},${tileRow(c.player)}`,
    `${gate.col},${gate.row}`,
  );
}

// ============================================================================
// Timed quiz maps: per-region countdown, the full-lockout timeout penalty,
// the speed bonus, the three inventory pools, Gift Boxes, and badge tiers.
//
// Unlike everything above, this drives the real `GameEngine` directly rather
// than mirroring its rules with the lower-level pieces. That is possible
// headlessly because the constructor and every method exercised below never
// touch the canvas, `document`, or `requestAnimationFrame` -- only `start()`,
// `resize()` and `render()` do, and none of them are called here. Movement is
// driven by writing straight into the engine's own `input.state` (the exact
// object its tick loop reads every frame), and time is advanced with
// `advanceTicks()`, a small seam added to engine.ts for exactly this purpose:
// it runs the same fixed-timestep `tick()` production play uses, just without
// waiting on `requestAnimationFrame` or sleeping for real seconds. See the
// timer note in AGENT_SPEC.md and the design doc for why the countdown has to
// be built this way.
//
// A few places below reach past a `private` field via `as unknown as {...}`
// (e.g. the player's world position, or the `QuizState` instance backing the
// inventory). TypeScript's `private` is compile-time only, and this is
// whitebox test setup, not a redesign: `player.worldX/Y` and every `QuizState`
// field touched are already runtime-public, and no engine.ts behavior below
// is faked -- only preconditions (seeded inventory, a "just solved" region)
// that would otherwise require re-walking a maze this file already proves
// reachable elsewhere in "the whole crossword is reachable on foot".
// ============================================================================

/** Bare stand-in for a canvas: start()/resize()/render() are never called, so nothing ever calls a method on it. */
const fakeCanvas = () => ({}) as unknown as HTMLCanvasElement;

/** Whitebox read of the player's current tile -- see the note above. There is no public position getter, and none is warranted for this alone. */
function engineTile(engine: GameEngine) {
  const { player } = engine as unknown as { player: Player };
  return { col: Math.floor(player.worldX / TILE_SIZE), row: Math.floor(player.worldY / TILE_SIZE) };
}

/** Whitebox handle on the engine's inventory/timer state, for seeding preconditions -- see the note above. */
function engineQuiz(engine: GameEngine) {
  return (engine as unknown as { quiz: QuizState }).quiz;
}

/** Whitebox handles used only to set up "a region just got solved" without re-walking the maze -- see the note above. */
function engineInternals(engine: GameEngine) {
  return engine as unknown as { puzzles: PuzzleState; checkStageCleared: () => void };
}

/** Advance one tick at a time until `done()` is true or `maxTicks` is exhausted, mirroring `walkUntil` above but keyed off engine state instead of a hand-rolled World. */
function tickUntil(engine: GameEngine, done: () => boolean, maxTicks = 4000): boolean {
  for (let i = 0; i < maxTicks && !done(); i++) engine.advanceTicks(1);
  return done();
}

/**
 * A minimal in-memory stand-in for `window.localStorage`.
 *
 * The existing script has no precedent for this -- `audio.ts`'s mute
 * persistence is never exercised headlessly today (grep confirms it), so
 * `storedMuted()` has only ever run down its SSR-safe `typeof window ===
 * "undefined"` branch in this file. Badge persistence needs the *other*
 * branch actually exercised -- real get/set round-tripping -- to prove
 * "never downgrade", so this adds the smallest seam that does that: a real
 * `window.localStorage` Node has never had, not a change to progress.ts's
 * own SSR guard or try/catch, which stay exactly as production has them.
 */
class FakeStorage {
  private store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}
const fakeStorage = new FakeStorage();
(globalThis as unknown as { window: { localStorage: FakeStorage } }).window = {
  localStorage: fakeStorage,
};

// --------------------------------------------------------------------------
console.log("\ntimed quiz: per-region countdown lengths");
{
  check("region 1 (The Crystal Vault)", QUESTION_DURATION_MS[1], 30_000);
  check("region 2 (The Ember Wastes)", QUESTION_DURATION_MS[2], 20_000);
  check("region 3 (The Overgrowth)", QUESTION_DURATION_MS[3], 10_000);
  assert(
    "difficulty ramps down region by region, via the timer alone",
    QUESTION_DURATION_MS[1] > QUESTION_DURATION_MS[2] &&
      QUESTION_DURATION_MS[2] > QUESTION_DURATION_MS[3],
  );
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: a question's timer actually expires (region 1, 30s)");
let snapshotA: GameSnapshot | null = null;
const engineA = new GameEngine(fakeCanvas(), (s) => {
  snapshotA = s;
});
{
  engineA.begin();
  // A Time Boost seeded before the timeout, spent again after the lockout
  // lifts -- proves the "blocked during lockout" checks below are actually
  // blocking on the lockout, not just failing because inventory is empty.
  engineQuiz(engineA).timeBoosts = 1;

  engineA.input.state.right = true;
  assert(
    "STRING's gate opens",
    tickUntil(engineA, () => engineA.getQuestionRemainingMs() !== null, 200),
  );
  engineA.input.state.right = false;

  assert("it is STRING", PUZZLES[snapshotA!.question!.index].id === "STRING@H3,3");
  const opened = engineA.getQuestionRemainingMs();
  assert(
    "a fresh 30s countdown starts the moment the question opens",
    opened !== null && opened > 29_000 && opened <= 30_000,
  );
  check("streak has not moved yet", snapshotA!.streak, 0);

  // Run the clock down to just short of the deadline: still open, no lockout.
  const nearEdge = Math.floor((opened! - 200) / TICK_MS);
  engineA.advanceTicks(nearEdge);
  assert(
    "still counting down just before the deadline",
    (engineA.getQuestionRemainingMs() ?? 0) > 0 && engineA.getLockoutRemainingMs() === null,
  );
  assert("question still open, no penalty yet", snapshotA!.question!.attempts === 0);

  // Cross it.
  engineA.advanceTicks(Math.ceil(400 / TICK_MS));
  assert(
    "the countdown reaching zero opens a full lockout",
    engineA.getQuestionRemainingMs() === null && engineA.getLockoutRemainingMs() !== null,
  );
  const lockout = engineA.getLockoutRemainingMs()!;
  assert("the lockout is the full 60s", lockout > 59_000 && lockout <= 60_000);
  check(
    "timeout counts as a wrong answer: attempts went up",
    snapshotA!.question!.attempts,
    1,
  );
  check("...and the streak reset, exactly like a rejected submission", snapshotA!.streak, 0);
  assert("the SAME question is still what's open", snapshotA!.question!.index === PUZZLES.findIndex((p) => p.id === "STRING@H3,3"));

  console.log("\ntimed quiz: full lockout blocks movement and every other interaction");
  const frozen = engineTile(engineA);
  assert("cannot answer while locked out", !engineA.answerQuestion("string"));
  assert("cannot take the per-word hint while locked out", !engineA.takeHint());
  assert("cannot spend the seeded Time Boost while locked out", !engineA.useTimeBoost());
  engineA.dismissQuestion();
  // A real snapshot flush, not a stale read: if the lockout guard on
  // `dismissQuestion` were missing, this call would have cleared `pending`
  // and set the dirty flag, and this `advanceTicks(0)` would surface it.
  engineA.advanceTicks(0);
  assert("cannot walk away while locked out", snapshotA!.question !== null);

  // "left" is the direction away from STRING's gate, so if suspension were
  // broken this would move (see the cheat test above for the terrain there).
  engineA.input.state.left = true;
  engineA.advanceTicks(30);
  engineA.input.state.left = false;
  const stillFrozen = engineTile(engineA);
  assert(
    "movement is fully suspended during the lockout",
    stillFrozen.col === frozen.col && stillFrozen.row === frozen.row,
  );

  console.log("\ntimed quiz: the same question reopens with a fresh timer once the lockout ends");
  const lockoutRemaining = engineA.getLockoutRemainingMs()!;
  engineA.advanceTicks(Math.floor((lockoutRemaining - 200) / TICK_MS));
  assert("still locked out just before it ends", engineA.getLockoutRemainingMs() !== null);
  engineA.advanceTicks(Math.ceil(400 / TICK_MS));

  assert("the lockout has lifted", engineA.getLockoutRemainingMs() === null);
  const reopened = engineA.getQuestionRemainingMs();
  assert("a fresh full-length timer is running again", reopened !== null && reopened > 29_000);
  assert(
    "it did NOT skip to a different question",
    PUZZLES[snapshotA!.question!.index].id === "STRING@H3,3",
  );
  assert("interactions work again now that the lockout is over", engineA.useTimeBoost());
  // `useTimeBoost()` sets the engine's dirty flag but -- like every mutating
  // engine method -- does not call `emit()` itself; only `frame()`/
  // `advanceTicks()` do. Production always has a live rAF loop supplying the
  // "next frame" that flushes it; headlessly, `advanceTicks(0)` stands in for
  // that (zero ticks, so it can never itself trip a timer).
  engineA.advanceTicks(0);
  check("...which spent the seeded Time Boost", snapshotA!.inventoryTimeBoosts, 0);

  // Answer it for real, comfortably under 50% of the new window remaining so
  // this particular solve does not also trigger a speed bonus (that flow is
  // covered on its own below) -- keeping this test about the timeout/lockout
  // cycle, not the reward on top of it.
  const beforeAnswer = engineA.getQuestionRemainingMs()!;
  engineA.advanceTicks(Math.ceil((beforeAnswer - 14_000) / TICK_MS));
  assert("well under half the window left", (engineA.getQuestionRemainingMs() ?? 0) <= 15_000);
  assert("answering correctly finally solves it", engineA.answerQuestion("string"));
  engineA.advanceTicks(0); // flush -- see the note above
  assert("no speed bonus this time -- too little time was left", !snapshotA!.speedBonusPending);
  check("question closed", snapshotA!.question, null);
  // 100 base - 20 for the one prior "wrong" (the timeout) = 80; not clean, no streak bonus.
  check("score reflects the timeout's attempts penalty, same formula as a wrong guess", snapshotA!.score, 80);
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: a fast correct answer offers a speed-bonus choice, which grants the chosen reward");
{
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engine.begin();
  engine.input.state.right = true;
  assert(
    "STRING's gate opens",
    tickUntil(engine, () => engine.getQuestionRemainingMs() !== null, 200),
  );
  engine.input.state.right = false;

  // Every mutating engine method below sets the dirty flag but relies on the
  // next `frame()`/`advanceTicks()` to actually flush a snapshot -- see the
  // note in the timeout/lockout test above. `flush()` stands in for that.
  const flush = () => engine.advanceTicks(0);

  const remaining = engine.getQuestionRemainingMs()!;
  assert("well over half the 30s window still remains", remaining > 15_000);

  assert("answered correctly and fast", engine.answerQuestion("string"));
  flush();
  assert("a speed bonus is now pending", snapshot!.speedBonusPending);
  assert(
    "the question stays open on the just-solved word, not a fresh one",
    snapshot!.question !== null && PUZZLES[snapshot!.question!.index].id === "STRING@H3,3",
  );
  check("the clean-solve score already landed", snapshot!.score, 150); // 100 + 50 clean bonus
  check("nothing granted yet -- the reward hasn't been picked", snapshot!.inventoryTimeBoosts, 0);
  assert("cannot submit another answer while a reward choice is pending", !engine.answerQuestion("string"));
  engine.dismissQuestion();
  flush();
  assert("cannot walk away while a reward choice is pending either", snapshot!.question !== null);

  engine.chooseSpeedBonus("timeBoosts");
  flush();
  assert("choosing a reward closes the question", snapshot!.question === null);
  assert("the pending choice is cleared", !snapshot!.speedBonusPending);
  check("+1 Time Boost was granted", snapshot!.inventoryTimeBoosts, 1);
  check("earning a reward does not count as spending one", snapshot!.inventoryItemsUsed, 0);
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: inventory hint / time boost / skip token spend as specified");
{
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engineQuiz(engine).hints = 2;
  engineQuiz(engine).timeBoosts = 1;
  engineQuiz(engine).skipTokens = 1;

  engine.begin();
  engine.input.state.right = true;
  assert(
    "STRING's gate opens",
    tickUntil(engine, () => engine.getQuestionRemainingMs() !== null, 200),
  );
  engine.input.state.right = false;
  const index = snapshot!.question!.index;
  // See the flush note in the speed-bonus test above.
  const flush = () => engine.advanceTicks(0);

  const scoreBefore = snapshot!.score;
  assert("inventory hint reveals a letter", engine.useInventoryHint());
  flush();
  check("no score penalty for an inventory hint", snapshot!.score, scoreBefore);
  check("one inventory hint spent", snapshot!.inventoryHints, 1);
  check("inventoryItemsUsed counts it", snapshot!.inventoryItemsUsed, 1);
  check(
    "the per-word hint budget is untouched -- separate pools",
    snapshot!.question!.hintsUsed,
    0,
  );
  assert("the pattern shows the revealed letter", snapshot!.question!.pattern[0] === "S");

  const before = engine.getQuestionRemainingMs()!;
  assert("time boost spends and extends the deadline", engine.useTimeBoost());
  flush();
  const after = engine.getQuestionRemainingMs()!;
  assert("about 5000ms were added", after - before > 4_900 && after - before < 5_100);
  check("one inventory time boost spent", snapshot!.inventoryTimeBoosts, 0);
  check("inventoryItemsUsed is now 2", snapshot!.inventoryItemsUsed, 2);

  assert("skip token solves without a correct submission", engine.useSkipToken());
  flush();
  check("question closed", snapshot!.question, null);
  assert("STRING is marked solved", snapshot!.words[index].solved);
  check("one inventory skip token spent", snapshot!.inventorySkipTokens, 0);
  check("inventoryItemsUsed is now 3", snapshot!.inventoryItemsUsed, 3);
  check("a skip is never a clean solve -- streak resets", snapshot!.streak, 0);

  const empty = new GameEngine(fakeCanvas(), () => undefined);
  empty.begin();
  empty.input.state.right = true;
  tickUntil(empty, () => empty.getQuestionRemainingMs() !== null, 200);
  empty.input.state.right = false;
  assert("useInventoryHint refuses with none in inventory", !empty.useInventoryHint());
  assert("useTimeBoost refuses with none in inventory", !empty.useTimeBoost());
  assert("useSkipToken refuses with none in inventory", !empty.useSkipToken());
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: Gift Box grants exactly the chosen reward, nothing else");
{
  const hints = new QuizState();
  hints.grantGift("hints");
  check("+2 Hints", hints.hints, GIFT_BOX_HINTS);
  check("nothing else granted", hints.timeBoosts + hints.skipTokens, 0);

  const boosts = new QuizState();
  boosts.grantGift("timeBoosts");
  check("+2 Time Boosts", boosts.timeBoosts, GIFT_BOX_TIME_BOOSTS);
  check("nothing else granted", boosts.hints + boosts.skipTokens, 0);

  const skip = new QuizState();
  skip.grantGift("skipTokens");
  check("+1 Skip Token", skip.skipTokens, GIFT_BOX_SKIP_TOKENS);
  check("nothing else granted", skip.hints + skip.timeBoosts, 0);
  check("granting a gift never counts as spending", skip.inventoryItemsUsed, 0);
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: badge tier priority -- Gold beats Silver beats Bronze");
{
  check("not finished yet: no badge", new QuizState().badgeTier(false), 0);

  const flawless = new QuizState();
  check("finished, flawless, no items used: Gold", flawless.badgeTier(true), 3);

  const flawlessButSpent = new QuizState();
  flawlessButSpent.inventoryItemsUsed = 2;
  check(
    "flawless still wins even if inventory was used: Gold",
    flawlessButSpent.badgeTier(true),
    3,
  );

  const cleanInventory = new QuizState();
  cleanInventory.markWrong();
  check("not flawless, but nothing spent: Silver", cleanInventory.badgeTier(true), 2);

  const neither = new QuizState();
  neither.markWrong();
  neither.inventoryItemsUsed = 1;
  check("not flawless AND something spent: Bronze", neither.badgeTier(true), 1);
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: badge persistence never downgrades a previously-earned tier");
{
  fakeStorage.clear();
  check("nothing stored yet reads as tier 0", storedBadgeTier(), 0);
  check("recording Silver persists it", recordBadgeTier(2), 2);
  check("stored tier is now Silver", storedBadgeTier(), 2);
  check("a later Bronze result does not downgrade it", recordBadgeTier(1), 2);
  check("stored tier is still Silver", storedBadgeTier(), 2);
  check("a later Gold result raises it", recordBadgeTier(3), 3);
  check("stored tier is now Gold", storedBadgeTier(), 3);
  check("recording Gold again is stable", recordBadgeTier(3), 3);
}

// --------------------------------------------------------------------------
console.log(
  "\ntimed quiz: Gift Box on region clear (never the final one); badge computed and persisted on finishing",
);
{
  fakeStorage.clear();
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  // `checkStageCleared`/`claimGift`/`acknowledgeStage`/`reset` are exercised
  // directly (see the whitebox note up top), which sets the engine's `dirty`
  // flag exactly like production does but never itself calls `emit()` --
  // that only happens from `frame()`/`advanceTicks()`. `advanceTicks(0)`
  // runs zero ticks (so it can never trip a timer) and just flushes the
  // pending snapshot, standing in for "the next real frame would have
  // reported this" after each such call.
  const flush = () => engine.advanceTicks(0);
  const solveRegion = (level: number) => {
    const internals = engineInternals(engine);
    for (const { p, i } of PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === level)) {
      internals.puzzles.answer(i, p.text);
    }
    internals.checkStageCleared();
    flush();
  };

  assert("claiming a gift with no stage cleared is refused", !engine.claimGift("hints"));

  solveRegion(1);
  assert("region 1 clearing reports stageCleared = 1", snapshot!.stageCleared === 1);
  assert("no badge yet -- region 1 is not the final one", snapshot!.runBadgeTier === null);
  assert("Gift Box can be claimed on a non-final clear", engine.claimGift("skipTokens"));
  flush();
  check("it grants a Skip Token", snapshot!.inventorySkipTokens, GIFT_BOX_SKIP_TOKENS);
  engine.acknowledgeStage();

  solveRegion(2);
  assert("region 2 clearing also offers a Gift Box", engine.claimGift("hints"));
  flush();
  check("it grants +2 Hints", snapshot!.inventoryHints, GIFT_BOX_HINTS);
  engine.acknowledgeStage();

  solveRegion(3);
  assert("the run is finished", snapshot!.stageCleared === 3);
  assert("no Gift Box on the final region's completion", !engine.claimGift("timeBoosts"));
  assert("a badge tier was computed", snapshot!.runBadgeTier !== null);
  check(
    "flawless (no wrong/timed-out answers) and nothing consumed -- Gold",
    snapshot!.runBadgeTier,
    3,
  );
  check("the persisted best-ever tier is now Gold", snapshot!.bestBadgeTier, 3);

  // A second, worse run must not erase the Gold already on record: a wrong
  // answer (breaking flawless) AND an inventory item spent (breaking the
  // Silver condition too), so this run lands squarely on Bronze.
  engine.reset();
  flush();
  engineQuiz(engine).markWrong();
  engineQuiz(engine).inventoryItemsUsed = 1;
  solveRegion(1);
  engine.acknowledgeStage();
  solveRegion(2);
  engine.acknowledgeStage();
  solveRegion(3);
  check("this run is only Bronze (not flawless)", snapshot!.runBadgeTier, 1);
  check(
    "but the persisted best-ever tier stays Gold -- never downgraded",
    snapshot!.bestBadgeTier,
    3,
  );
}

// --------------------------------------------------------------------------
console.log("\ntimed quiz: a cheated finish earns Bronze but never Silver or Gold");
{
  fakeStorage.clear();
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engine.begin();
  // `openCheatPrompt`/`togglePause` both gate on `status === "ready"`, which
  // only `start()`'s asset-loading flow ever sets -- and `start()` is
  // exactly what this whole file avoids calling, since it touches the
  // canvas/DOM. Every rule under test here is unaffected by `status`, so
  // this whitebox nudge (not a redesign) lets the real cheat-prompt flow run
  // the same way it would once assets have actually loaded.
  (engine as unknown as { status: string }).status = "ready";
  engine.openCheatPrompt();
  assert("cheat password accepted", engine.submitCheat(CHEAT_CODE));

  // Teleport straight to the princess rather than ghost-walking the whole
  // map -- `checkArrival()` only cares about the player's current tile, and
  // ghost movement across 2500 tiles is already covered by the cheat tests
  // above; this test is about the badge, not the walk.
  const internals = engine as unknown as { player: Player; checkArrival: () => void };
  internals.player.placeAt(PRINCESS_TILE[0], PRINCESS_TILE[1]);
  internals.checkArrival();
  engine.advanceTicks(0); // flush the snapshot -- see the note in the Gift Box test above

  assert("the run is reported finished", snapshot!.stageCleared === 3);
  check("a cheated finish is capped at Bronze, not Gold", snapshot!.runBadgeTier, 1);
  check("Bronze from a cheated finish still persists as the best-ever tier", snapshot!.bestBadgeTier, 1);
}

// --------------------------------------------------------------------------
console.log("\nrun timer: recordBestTime never raises what is already stored");
{
  fakeStorage.clear();
  check("nothing stored yet reads as null", storedBestTimeMs(), null);
  check("first recorded time is stored as-is", recordBestTime(5000), 5000);
  check("stored time is now 5000", storedBestTimeMs(), 5000);
  check("a slower time does not raise it", recordBestTime(9000), 5000);
  check("stored time is still 5000", storedBestTimeMs(), 5000);
  check("a faster time lowers it", recordBestTime(2000), 2000);
  check("stored time is now 2000", storedBestTimeMs(), 2000);
  check("recording the same time again is stable", recordBestTime(2000), 2000);
}

// --------------------------------------------------------------------------
console.log(
  "\nrun timer: advances only during real play, freezing for an explicit pause and for a StageCleared banner",
);
{
  fakeStorage.clear();
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engine.begin();

  engine.advanceTicks(10);
  checkMs("10 ticks of real play advance the run clock", engine.getElapsedMs(), 10 * TICK_MS);

  engine.setPaused(true);
  engine.advanceTicks(10);
  checkMs("ticks while paused do not advance it", engine.getElapsedMs(), 10 * TICK_MS);

  engine.setPaused(false);
  engine.advanceTicks(5);
  checkMs("resuming picks the clock back up where it left off", engine.getElapsedMs(), 15 * TICK_MS);

  // A StageCleared banner (region 1's, here) suspends it too, same as an
  // explicit pause -- it is dead time waiting on a Gift Box click, not skill.
  const internals = engineInternals(engine);
  for (const { p, i } of PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === 1)) {
    internals.puzzles.answer(i, p.text);
  }
  internals.checkStageCleared();
  engine.advanceTicks(0); // flush -- see the note in the Gift Box test above
  const atBanner = engine.getElapsedMs();
  checkMs(
    "the snapshot's stageClearedTimeMs agrees with the frozen clock -- this is what StageCleared reads instead of polling the engine",
    snapshot!.stageClearedTimeMs!,
    atBanner,
  );
  engine.advanceTicks(10);
  checkMs("the StageCleared banner freezes it too", engine.getElapsedMs(), atBanner);
  checkMs("...and the snapshot's copy stays frozen right along with it", snapshot!.stageClearedTimeMs!, atBanner);

  engine.acknowledgeStage();
  engine.advanceTicks(0); // flush -- see the note in the Gift Box test above
  check("dismissing the banner clears stageClearedTimeMs too", snapshot!.stageClearedTimeMs, null);
  engine.advanceTicks(5);
  checkMs("dismissing the banner resumes it", engine.getElapsedMs(), atBanner + 5 * TICK_MS);
}

// --------------------------------------------------------------------------
console.log(
  "\nrun timer: a genuine finish records a new best time; a cheated finish reports its own time but never sets the record",
);
{
  fakeStorage.clear();
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engine.begin();
  const flush = () => engine.advanceTicks(0);
  const solveRegion = (level: number) => {
    const internals = engineInternals(engine);
    for (const { p, i } of PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.level === level)) {
      internals.puzzles.answer(i, p.text);
    }
    internals.checkStageCleared();
    flush();
  };

  engine.advanceTicks(20);
  solveRegion(1);
  engine.acknowledgeStage();
  solveRegion(2);
  engine.acknowledgeStage();
  solveRegion(3);

  assert("the run is finished", snapshot!.stageCleared === 3);
  checkMs("runTimeMs is reported for a genuine finish", snapshot!.runTimeMs!, 20 * TICK_MS);
  checkMs("it becomes the persisted best time", snapshot!.bestTimeMs!, 20 * TICK_MS);
  checkMs("...and storage agrees", storedBestTimeMs()!, 20 * TICK_MS);

  // A slower second run must not erase the faster one already on record.
  engine.reset();
  flush();
  engine.advanceTicks(100);
  solveRegion(1);
  engine.acknowledgeStage();
  solveRegion(2);
  engine.acknowledgeStage();
  solveRegion(3);
  checkMs("a slower run still reports its own (slower) time", snapshot!.runTimeMs!, 100 * TICK_MS);
  checkMs("but the persisted best time is untouched", snapshot!.bestTimeMs!, 20 * TICK_MS);

  // A cheated finish reaches the princess almost instantly and must never be
  // allowed to set the record -- otherwise the cheat would make "fastest
  // finish" meaningless.
  engine.reset();
  flush();
  engine.advanceTicks(3);
  (engine as unknown as { status: string }).status = "ready";
  engine.openCheatPrompt();
  assert("cheat password accepted", engine.submitCheat(CHEAT_CODE));
  const internals = engine as unknown as { player: Player; checkArrival: () => void };
  internals.player.placeAt(PRINCESS_TILE[0], PRINCESS_TILE[1]);
  internals.checkArrival();
  flush();

  assert("the cheated run is reported finished", snapshot!.stageCleared === 3);
  checkMs("its own (tiny) time is still reported", snapshot!.runTimeMs!, 3 * TICK_MS);
  checkMs("the best time on record is unaffected by the cheat", snapshot!.bestTimeMs!, 20 * TICK_MS);
  checkMs("...and storage agrees", storedBestTimeMs()!, 20 * TICK_MS);
}

// --------------------------------------------------------------------------
console.log(
  "\nreturnToTitle: leaving the final StageCleared screen resets the run and hands control back to the title screen",
);
{
  fakeStorage.clear();
  let snapshot: GameSnapshot | null = null;
  const engine = new GameEngine(fakeCanvas(), (s) => {
    snapshot = s;
  });
  engine.begin();
  // Same whitebox nudge as the cheated-finish test above.
  (engine as unknown as { status: string }).status = "ready";
  engine.openCheatPrompt();
  engine.submitCheat(CHEAT_CODE);

  const internals = engine as unknown as {
    player: Player;
    checkArrival: () => void;
    started: boolean;
    paused: boolean;
    audio: { victory: boolean };
  };
  internals.player.placeAt(PRINCESS_TILE[0], PRINCESS_TILE[1]);
  internals.checkArrival();
  engine.advanceTicks(0); // flush -- see the note in the Gift Box test above

  assert("the run is reported finished", snapshot!.stageCleared === 3);
  assert("the victory fanfare turns on when the princess is reached", internals.audio.victory);

  engine.returnToTitle();
  engine.advanceTicks(0);

  assert("the StageCleared banner is gone", snapshot!.stageCleared === null);
  check("score is back to zero", snapshot!.score, 0);
  check(
    "the player is back at region 1's spawn column",
    tileCol(internals.player),
    LEVELS[0].spawn[0],
  );
  check(
    "the player is back at region 1's spawn row",
    tileRow(internals.player),
    LEVELS[0].spawn[1],
  );
  assert("the engine is no longer started, so begin() works again", !internals.started);
  assert("the simulation sits paused behind the title screen", internals.paused);
  assert("the victory fanfare is cut once the title screen is reached", !internals.audio.victory);
}

console.log(
  failures === 0 ? "\nAll gameplay checks passed.\n" : `\n${failures} check(s) FAILED.\n`,
);
process.exit(failures === 0 ? 0 : 1);
