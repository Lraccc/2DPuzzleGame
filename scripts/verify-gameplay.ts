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
import { TILE_SIZE, WORLD_COLS, WORLD_ROWS } from "../src/game/constants";
import { checkObject } from "../src/game/collision";
import { createObjects, keyOf, type GameObject } from "../src/game/objects";
import { Player } from "../src/game/player";
import {
  PUZZLES,
  PuzzleState,
  WordTracker,
  hintBudget,
  missingClues,
  wordId,
} from "../src/game/words";
import { GATES, ACCESS } from "../src/game/data/objects";
import { DOORS } from "../src/game/data/links";
import { WORDS } from "../src/game/data/words";
import { LEVELS } from "../src/game/levels";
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
function newWorld(col = 3, row = 2): World {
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
  check("objects placed (303 gates + 2 stage doors)", w.objects.size, 305);
  check("answerable words", PUZZLES.length, 41);
  check("words with no clue", missingClues().length, 0);
  check("player starts at tile (3,2)", `${tileCol(w.player)},${tileRow(w.player)}`, "3,2");
}

// --------------------------------------------------------------------------
console.log("\nevery gate is either answerable or a free connector");
{
  const puzzles = new PuzzleState();
  const all = [...GATES.map(([c, r]) => [c, r] as const), ACCESS];
  const locked = all.filter(([c, r]) => !puzzles.isUnlocked(c, r));
  const free = all.filter(([c, r]) => puzzles.isUnlocked(c, r));
  check("gates behind a question", locked.length, 269);
  check("free connector gates", free.length, 34);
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
  run(60, "down", w);
  check("nothing cleared", w.objects.size, before);
  check("player pinned at spawn row", tileRow(w.player), 2);
  assert("a question was raised", w.asked !== null);
  check("it is STRING", PUZZLES[w.asked!].id, "STRING@V3,3");
  check("clue is present", PUZZLES[w.asked!].clue.length > 10, true);
}

// --------------------------------------------------------------------------
console.log("\nanswer checking");
{
  const p = new PuzzleState();
  const string = puzzleNamed("STRING@V3,3");
  assert("wrong answer rejected", !p.answer(string, "ARRAY"));
  assert("not solved after a wrong answer", !p.isSolved(string));
  assert("correct answer accepted", p.answer(string, "string"));
  assert("solved", p.isSolved(string));

  const ge = puzzleNamed("GAMEENGINE@H12,8");
  assert("spacing is ignored", new PuzzleState().answer(ge, "game engine"));
  assert("run-together also works", new PuzzleState().answer(ge, "GAMEENGINE"));

  const am = puzzleNamed("ACCESSMODIFIER@V14,29");
  assert("ACCESS MODIFIER accepted", new PuzzleState().answer(am, "Access Modifier"));

  // Two words are misspelled in the original map art; both spellings pass.
  const id = puzzleNamed("IDHERITANCE@V22,31");
  assert("map spelling IDHERITANCE accepted", new PuzzleState().answer(id, "idheritance"));
  assert("real spelling INHERITANCE accepted", new PuzzleState().answer(id, "inheritance"));
  const ab = puzzleNamed("ABTRACTION@H27,45");
  assert("map spelling ABTRACTION accepted", new PuzzleState().answer(ab, "abtraction"));
  assert("real spelling ABSTRACTION accepted", new PuzzleState().answer(ab, "abstraction"));
}

// --------------------------------------------------------------------------
console.log("\nsolving unlocks but does NOT clear the tiles");
{
  const w = newWorld();
  run(60, "down", w); // raises the STRING question
  const before = w.objects.size;

  assert("STRING answered", w.puzzles.answer(puzzleNamed("STRING@V3,3"), "STRING"));
  check("no tiles cleared by answering alone", w.objects.size, before);
  assert("(3,3) still present", w.objects.has(keyOf(3, 3)));
  assert("(3,3) is now unlocked", w.puzzles.isUnlocked(3, 3));
  check("STRING not yet uncovered", w.found.includes("STRING"), false);

  // Only walking removes them, one tile at a time.
  run(1, "down", w);
  check("one tile cleared after one tick of walking", w.objects.size, before - 1);
  assert("(3,3) gone", !w.objects.has(keyOf(3, 3)));
  assert("(3,4) still there", w.objects.has(keyOf(3, 4)));

  assert("walked to row 8", walkUntil(w, "down", (x) => tileRow(x.player) === 8));
  assert("STRING now uncovered", w.found.includes("STRING"));
  for (let row = 3; row <= 8; row++) {
    assert(`gate at (3,${row}) cleared`, !w.objects.has(keyOf(3, row)));
  }
}

// --------------------------------------------------------------------------
console.log("\ncrossing letters, and the next word still asks");
{
  const w = newWorld();
  run(60, "down", w);
  w.puzzles.answer(puzzleNamed("STRING@V3,3"), "STRING");
  walkUntil(w, "down", (x) => tileRow(x.player) === 8);

  // (3,8) is the G of STRING and also the G of GATEWAY.
  const gateway = puzzleNamed("GATEWAY@H3,8");
  assert("GATEWAY is still locked", !w.puzzles.isSolved(gateway));
  assert("(4,8) is locked", !w.puzzles.isUnlocked(4, 8));

  w.asked = null;
  run(60, "right", w);
  check("blocked at column 3", tileCol(w.player), 3);
  assert("GATEWAY question raised", w.asked !== null);
  check("it is GATEWAY", PUZZLES[w.asked!].id, "GATEWAY@H3,8");

  w.puzzles.answer(gateway, "gateway");
  assert("walked east to column 9", walkUntil(w, "right", (x) => tileCol(x.player) >= 9));
  assert("GATEWAY uncovered", w.found.includes("GATEWAY"));
}

// --------------------------------------------------------------------------
console.log("\nfree connector tiles need no answer");
{
  // (34,20) belongs to no curated word -- one of the 19 pure connectors.
  const w = newWorld(34, 19);
  assert("connector is unlocked from the start", w.puzzles.isUnlocked(34, 20));
  assert("connector tile is present", w.objects.has(keyOf(34, 20)));
  w.asked = null;
  run(30, "down", w);
  assert("cleared without a question", !w.objects.has(keyOf(34, 20)));
  check("no question was raised", w.asked, null);
}

// --------------------------------------------------------------------------
console.log("\ncollision fixes (CollisionChecker.java bugs 1 and 2)");
{
  const objects = createObjects();
  const p = new Player(3, 8); // (4,8) holds a gate
  p.direction = "right";
  assert("gate to the right is detected", checkObject(p, objects).blocked);

  const p2 = new Player(5, 8); // (4,8) holds a gate
  p2.direction = "left";
  assert("gate to the left is detected", checkObject(p2, objects).blocked);

  const r = new Player(3, 8);
  for (let i = 0; i < 60; i++) r.update(held("right"), objects, () => false);
  check("blocked moving right", tileCol(r), 3);

  const l = new Player(5, 8);
  for (let i = 0; i < 60; i++) l.update(held("left"), objects, () => false);
  check("blocked moving left", tileCol(l), 5);
}

// --------------------------------------------------------------------------
console.log("\nterrain walkability");
{
  let walkable = 0;
  for (let row = 0; row < WORLD_ROWS; row++)
    for (let col = 0; col < WORLD_COLS; col++) if (isWalkable(col, row)) walkable++;
  // 303 corridor + 3 spawns + 14 joining the regions + 8 ringing the princess.
  check("walkable cells in the whole map", walkable, 328);

  assert("floor is walkable", isWalkable(26, 9) && tileAt(26, 9).kind === "floor");
  assert("letters are walkable", isWalkable(3, 8) && tileAt(3, 8).kind === "letter");
  assert("walls block", !isWalkable(2, 8) && tileAt(2, 8).kind === "wall");
  assert("rock blocks", !isWalkable(1, 8) && tileAt(1, 8).kind === "rock");
  assert("lava blocks", !isWalkable(49, 8) && tileAt(49, 8).kind === "lava");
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
  check("gates reachable from a spawn", allGates.filter((g) => reached.has(g)).length, 303);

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
  // Row 8 is GATEWAY (cols 3-9), a wall at col 10, then GAMEENGINE (cols 12-21).
  // Clearing GATEWAY must not let the player walk straight into GAMEENGINE;
  // that stretch has to be reached the long way round, through other words.
  const p = new Player(9, 8);
  for (let i = 0; i < 120; i++) p.update(held("right"), objects, () => false);
  check("stopped by the wall at column 10", Math.floor(p.worldX / TILE_SIZE), 9);

  // And the map edge, which in the Java threw and killed the game thread.
  const edge = new Player(3, 2);
  for (let i = 0; i < 200; i++) edge.update(held("up"), objects, () => false);
  assert("cannot leave the map going north", edge.worldY >= 0);
}

// --------------------------------------------------------------------------
console.log("\ncornering assist");
{
  const objects = new Map<string, GameObject>(); // no gates, just terrain
  // Walk part-way down column 3 so the player sits mid-tile, then turn east
  // along row 8. Without the assist this fails from 7 of 12 sub-tile offsets.
  const offsets = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44];
  let turned = 0;
  for (const offset of offsets) {
    const p = new Player(3, 8);
    p.worldY = 8 * TILE_SIZE - offset; // 0 = tile-aligned, 44 = almost a tile north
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
  const bare = new Map<string, GameObject>();
  bare.set(keyOf(DOORS[0].col, DOORS[0].row), door12!);
  const p = new Player(DOORS[0].col - 1, DOORS[0].row);
  for (let i = 0; i < 80; i++) p.update(held("right"), bare, () => false);
  check("sealed door blocks", tileCol(p), DOORS[0].col - 1);

  // ...and lets them through once the engine consumes it.
  const open = new Map<string, GameObject>();
  const p2 = new Player(DOORS[0].col - 1, DOORS[0].row);
  for (let i = 0; i < 80; i++) p2.update(held("right"), open, () => true);
  assert("open passage lets the player through", tileCol(p2) > DOORS[0].col);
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
  check("region 1 words", region1.length, 16);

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
  check("walkable tiles", walkable, 328);
  check("reachable on foot from stage 1", reached.size, walkable);

  for (const level of LEVELS) {
    assert(
      `stage ${level.id} spawn is reachable by walking`,
      reached.has(keyOf(level.spawn[0], level.spawn[1])),
    );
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
  check("GAMEENGINE (10)", hintBudget(10), 3);
  check("ACCESSMODIFIER (14)", hintBudget(14), 4);
  assert(
    "a hint never reveals half a word or more",
    PUZZLES.every((p) => hintBudget(p.text.length) < p.text.length / 2),
  );

  const string = puzzleNamed("STRING@V3,3");
  const fresh = createObjects();
  check("no hints: all blank", render(patternFor(string, fresh, 0)), "______");
  check("one hint fills the leftmost blank", render(patternFor(string, fresh, 1)), "S_____");
  check("two hints", render(patternFor(string, fresh, 2)), "ST____");

  // Crossing letters come free. GATEWAY shares its G at (3,8) with STRING, so
  // uncovering STRING must fill that square in for GATEWAY without a hint.
  const w = newWorld();
  run(60, "down", w);
  w.puzzles.answer(string, "STRING");
  walkUntil(w, "down", (x) => tileRow(x.player) === 8);
  const gateway = puzzleNamed("GATEWAY@H3,8");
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
  // Straight up out of the spawn is rock two tiles in.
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

console.log(
  failures === 0 ? "\nAll gameplay checks passed.\n" : `\n${failures} check(s) FAILED.\n`,
);
process.exit(failures === 0 ? 0 : 1);
