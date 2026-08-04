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
import { HITBOX, TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH } from "../src/game/constants";
import { checkObject, checkTile } from "../src/game/collision";
import { createObjects, keyOf, type GameObject } from "../src/game/objects";
import { Player } from "../src/game/player";
import { PUZZLES, PuzzleState, WordTracker, missingClues, wordId } from "../src/game/words";
import { GATES, ACCESS } from "../src/game/data/objects";
import { WORDS } from "../src/game/data/words";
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
  check("objects placed", w.objects.size, 303);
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
console.log("\nworld bounds (Java bug 3: this used to throw and kill the thread)");
{
  // The hitbox is inset from the sprite (8px left/right, 16px top), so the
  // player legitimately walks a little past the tile grid before stopping.
  // What must hold is that the collision body never leaves the world.
  const objects = createObjects();
  for (const [dir, col, row] of [
    ["left", 0, 24],
    ["up", 24, 0],
    ["right", 49, 24],
    ["down", 24, 49],
  ] as const) {
    const p = new Player(col, row);
    for (let i = 0; i < 200; i++) p.update(held(dir), objects, () => false);
    const inside =
      p.worldX + HITBOX.x >= 0 &&
      p.worldY + HITBOX.y >= 0 &&
      p.worldX + HITBOX.x + HITBOX.w <= WORLD_WIDTH &&
      p.worldY + HITBOX.y + HITBOX.h <= WORLD_HEIGHT;
    assert(`walking ${dir} into the edge keeps the hitbox in the world`, inside);

    const before = { x: p.worldX, y: p.worldY };
    for (let i = 0; i < 20; i++) p.update(held(dir), objects, () => false);
    assert(
      `walking ${dir} comes to a stop`,
      p.worldX === before.x && p.worldY === before.y,
    );
  }

  const edge = new Player(0, 24);
  edge.worldX = -HITBOX.x; // hitbox flush with the world's left edge
  edge.direction = "left";
  assert("checkTile reports the edge", checkTile(edge));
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

console.log(
  failures === 0 ? "\nAll gameplay checks passed.\n" : `\n${failures} check(s) FAILED.\n`,
);
process.exit(failures === 0 ? 0 : 1);
