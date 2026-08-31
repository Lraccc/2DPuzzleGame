/**
 * One-off generator: reads the original Java project and emits the TypeScript
 * data modules the game runs on. Run it once, commit the output.
 *
 *   npm run extract
 *
 * The Java source is the only authority for the crossword layout.
 * `AssetSetter.setObject()` is 1200 lines of hand-written
 * `gp.obj[i] = new Obj_Gate(); ... worldX = N * tileSize;` and transcribing 310
 * entries by hand would be unverifiable, so we parse it instead and assert the
 * totals below. If an assertion fails, the parse is wrong -- fix it before
 * touching anything else.
 *
 * Output:
 *   data/terrain.ts   the map as one editable character grid (see TERRAIN_CHARS)
 *   data/objects.ts   gate coordinates
 *   data/words.ts     the hidden words and the cells they occupy
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = resolve(HERE, "..");
const JAVA = resolve(PROJECT, "..", "JAVAPuzzGame");
const OUT = join(PROJECT, "src", "game", "data");

const WORLD_COLS = 50;
const WORLD_ROWS = 50;
const LETTER_MIN = 35; // tile id 35 == 'A'
const LETTER_MAX = 60; // tile id 60 == 'Z'

/** Must match LEVELS in src/game/levels.ts; verify-gameplay.ts asserts it. */
const SPAWNS = [
  [3, 2],
  [26, 9],
  [12, 30],
];

/**
 * Passages carved between the three regions, which in the Java were three
 * disconnected islands of corridor.
 *
 * Each is gated by a door object at `door` that only opens once every word in
 * region `from` is solved, so the map is physically continuous but progression
 * is still earned. Endpoints were chosen as the closest pair of existing
 * walkable cells across each boundary: (21,9)->(26,9) is a gap of 4, and
 * (30,22)->(31,32) a gap of 10.
 */
const LINKS = [
  {
    from: 1,
    to: 2,
    door: [22, 9],
    cells: [
      [22, 9], [23, 9], [24, 9], [25, 9],
    ],
  },
  {
    from: 2,
    to: 3,
    door: [30, 23],
    cells: [
      [30, 23], [30, 24], [30, 25], [30, 26], [30, 27],
      [30, 28], [30, 29], [30, 30], [30, 31], [30, 32],
    ],
  },
];

/**
 * The clearing at the end of the road, where the princess stands.
 *
 * ABTRACTION is the last word of The Overgrowth and its final letter sits at
 * (36,45); this carves the eight cells ringing (38,45) so the warrior can walk
 * off the end of that word and stand with her. Her own tile is deliberately
 * left as scenery -- she is drawn there, and leaving it unwalkable is what stops
 * the player from standing inside her.
 *
 * This does not weaken the one-tile-corridor rule. The grove is a terminal
 * dead-end hanging off the very last letter of the region, so there is nothing
 * behind it to reach and no gate it lets anyone walk around.
 */
const GROVE = [
  [37, 44], [38, 44], [39, 44],
  [37, 45], /* princess */ [39, 45],
  [37, 46], [38, 46], [39, 46],
];

/**
 * Original tile id -> scenery character. Only used for cells OUTSIDE the
 * walkable corridor, which is why nothing here is walkable.
 *
 * The Java's ids 12-20 and 22-26 are a nine-slice stone frame drawn around the
 * crossword corridors; they all collapse to plain wall. Ids 18, 24 and 33 are
 * loaded by TileManager but never actually placed in map01.txt.
 */
const SCENERY = {
  10: ",", // hole.png       -- cave rock, the bulk of region 1
  11: "#", // Ground1.3.png  -- region 1 border
  12: "#", 13: "#", 14: "#", 15: "#", 16: "#", 17: "#", 18: ",",
  19: "#", 20: "#", 22: "#", 23: "#", 24: "#", 25: "#", 26: "#",
  21: "*", // Crystal.png
  27: "^", // Ground1.14.png -- scorched ash, the bulk of region 2
  28: "~", // Fire.png
  29: "#", 30: "#", 31: "#",
  32: ";", // Ground1.18.png -- grass, the bulk of region 3
  33: ";", // Grass.png
  34: "#",
};

// Expected totals, derived from the Java. Any drift means a bad parse.
// Region counts are post-dedupe: the Java writes 103/118/89 objects by index
// range, and the 7 duplicated coordinates fall 4/2/1 across the three levels.
const EXPECT = {
  parsedEntries: 310,
  letterCells: 284,
  objectCoords: 303,
  gatesAfterDedupe: 302,
  duplicates: 7,
  uncoveredLetters: 0,
  regionCounts: { 1: 99, 2: 116, 3: 88 },
  // 303 corridor + 3 spawns + 14 carved link tiles + 8 princess grove
  walkableCells: 328,
  doors: 2,
};

const problems = [];
const check = (label, actual, expected) => {
  const ok = actual === expected;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}: ${actual}${ok ? "" : ` (expected ${expected})`}`);
  if (!ok) problems.push(`${label}: got ${actual}, expected ${expected}`);
};

if (!existsSync(JAVA)) {
  console.error(`Java source not found at ${JAVA}`);
  process.exit(1);
}

const key = (col, row) => `${col},${row}`;

// --------------------------------------------------------------------------
// 1. The original tile-id grid.
// --------------------------------------------------------------------------
const mapText = readFileSync(join(JAVA, "res", "maps", "map01.txt"), "utf8");
const IDS = mapText
  .trim()
  .split(/\r?\n/)
  .map((line) => line.trim().split(/\s+/).map(Number));

console.log("\nmap01.txt");
check("rows", IDS.length, WORLD_ROWS);
check("cols (every row)", IDS.every((r) => r.length === WORLD_COLS) ? WORLD_COLS : -1, WORLD_COLS);

const isLetterId = (id) => id >= LETTER_MIN && id <= LETTER_MAX;
const letterOf = (id) => String.fromCharCode(65 + id - LETTER_MIN);
const letterCells = new Set();
for (let row = 0; row < WORLD_ROWS; row++) {
  for (let col = 0; col < WORLD_COLS; col++) {
    if (isLetterId(IDS[row][col])) letterCells.add(key(col, row));
  }
}
check("letter cells", letterCells.size, EXPECT.letterCells);

// --------------------------------------------------------------------------
// 2. Objects, parsed out of AssetSetter.java.
// --------------------------------------------------------------------------
const assetSetter = readFileSync(join(JAVA, "src", "main", "AssetSetter.java"), "utf8");
const OBJ_RE =
  /gp\.obj\[(\d+)\]\s*=\s*new\s+(\w+)\(\);\s*gp\.obj\[\1\]\.worldX\s*=\s*(\d+)\s*\*\s*gp\.tileSize;\s*gp\.obj\[\1\]\.worldY\s*=\s*(\d+)\s*\*\s*gp\.tileSize;/g;

const parsed = [];
for (const m of assetSetter.matchAll(OBJ_RE)) {
  parsed.push({ index: Number(m[1]), cls: m[2], col: Number(m[3]), row: Number(m[4]) });
}

console.log("\nAssetSetter.java");
console.log(`        indices ${Math.min(...parsed.map((p) => p.index))}-${Math.max(...parsed.map((p) => p.index))} (281, 282 and 288 are never assigned)`);
check("parsed entries", parsed.length, EXPECT.parsedEntries);

const seen = new Set();
const gates = [];
let access = null;
let duplicates = 0;
for (const p of parsed) {
  const cell = key(p.col, p.row);
  if (seen.has(cell)) {
    duplicates++;
    continue;
  }
  seen.add(cell);
  if (p.cls === "Obj_EmptyTile") access = [p.col, p.row];
  else gates.push([p.col, p.row]);
}

check("unique object coords", seen.size, EXPECT.objectCoords);
check("gates after dedupe", gates.length, EXPECT.gatesAfterDedupe);
check("duplicate coords dropped", duplicates, EXPECT.duplicates);
console.log(`  ok    access pickup at (${access?.join(", ")})`);

const uncovered = [...letterCells].filter((c) => !seen.has(c));
check("letters left uncovered", uncovered.length, EXPECT.uncoveredLetters);

// --------------------------------------------------------------------------
// 3. Regions.
// --------------------------------------------------------------------------
const regionOf = (col, row) => (row >= 26 ? 3 : col >= 25 ? 2 : 1);
const regionCounts = { 1: 0, 2: 0, 3: 0 };
for (const cell of seen) {
  const [col, row] = cell.split(",").map(Number);
  regionCounts[regionOf(col, row)]++;
}
console.log("\nregions");
for (const level of [1, 2, 3]) check(`level ${level} objects`, regionCounts[level], EXPECT.regionCounts[level]);

// --------------------------------------------------------------------------
// 4. Terrain. The walkable region is exactly the crossword corridor plus the
//    three spawn tiles -- everything else is scenery.
//
//    This is deliberate. The corridor is one tile wide, so the gates are the
//    only way through it; if the surrounding ground were walkable the player
//    could stroll around a locked word and never answer its question.
// --------------------------------------------------------------------------
const walkable = new Set([...seen, ...SPAWNS.map(([c, r]) => key(c, r))]);
for (const link of LINKS) for (const [c, r] of link.cells) walkable.add(key(c, r));
for (const [c, r] of GROVE) walkable.add(key(c, r));
check("walkable cells", walkable.size, EXPECT.walkableCells);
check("stage doors", LINKS.length, EXPECT.doors);

// A link that starts or ends nowhere would leave a stage stranded.
const anchors = new Set([...seen, ...SPAWNS.map(([c, r]) => key(c, r))]);
for (const link of LINKS) {
  const touching = (cell) =>
    [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dc, dr]) =>
      anchors.has(key(cell[0] + dc, cell[1] + dr)),
    );
  const ends = [link.cells[0], link.cells[link.cells.length - 1]];
  check(
    `link ${link.from}->${link.to} joins the corridor at both ends`,
    ends.filter(touching).length,
    2,
  );
}

const grid = [];
for (let row = 0; row < WORLD_ROWS; row++) {
  let line = "";
  for (let col = 0; col < WORLD_COLS; col++) {
    const id = IDS[row][col];
    const cell = key(col, row);
    if (walkable.has(cell)) {
      // Letters stay letters so they can be drawn once uncovered.
      line += isLetterId(id) ? letterOf(id) : ".";
    } else {
      const ch = SCENERY[id];
      if (!ch) {
        problems.push(`no scenery mapping for tile id ${id} at ${cell}`);
        line += ",";
      } else {
        line += ch;
      }
    }
  }
  grid.push(line);
}

// Reachability. With the links carved, the entire walkable set must now be ONE
// component reachable from the level 1 spawn -- that is what makes the three
// stages a single continuous map rather than three islands joined by a button.
// (Doors are objects, not terrain, so they do not affect this fill; they gate
// *when* the player may pass, not whether a route exists.)
console.log("\nreachability");
{
  const start = key(SPAWNS[0][0], SPAWNS[0][1]);
  const stack = [start];
  const reached = new Set(stack);
  while (stack.length) {
    const [col, row] = stack.pop().split(",").map(Number);
    for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nb = key(col + dc, row + dr);
      if (walkable.has(nb) && !reached.has(nb)) {
        reached.add(nb);
        stack.push(nb);
      }
    }
  }
  check("every walkable tile reachable from stage 1 spawn", reached.size, walkable.size);
  for (const level of [1, 2, 3]) {
    const target = [...seen].filter((c) => {
      const [col, row] = c.split(",").map(Number);
      return regionOf(col, row) === level;
    });
    check(
      `level ${level}: gates reachable on foot`,
      target.filter((c) => reached.has(c)).length,
      target.length,
    );
  }
}

// --------------------------------------------------------------------------
// 5. Words: runs of >= 3 letter tiles, horizontal and vertical.
// --------------------------------------------------------------------------
const CURATED = new Set([
  "STRING", "GATEWAY", "GAMEENGINE", "PROXY", "NULLIFY", "INFER", "AGENDA",
  "LANGUAGE", "PATCH", "COMPILE", "SUBSTRING", "CANCEL", "SEAL", "EXECUTE",
  "CLASSLESS", "WIRELESS", "RECURRENCE", "FUNCTION", "ALARMING", "INHERITANCE",
  "MAIN", "SOLUTION", "INTERFACE", "FLOAT", "MODULE", "ASSIGN", "CYCLE",
  "RANDOM", "CONST", "ACCESSMODIFIER", "STATIC", "IDHERITANCE", "CLASS",
  "OVERLOAD", "ENCAPSULATION", "CONSTRUCTOR", "STATE", "OBJECT", "ABTRACTION",
]);

const words = [];
const pushRun = (run, dir) => {
  if (run.length < 3) return;
  const text = run.map(([c, r]) => letterOf(IDS[r][c])).join("");
  const [col, row] = run[0];
  words.push({ text, dir, col, row, cells: run, curated: CURATED.has(text), level: regionOf(col, row) });
};

for (let row = 0; row < WORLD_ROWS; row++) {
  let run = [];
  for (let col = 0; col <= WORLD_COLS; col++) {
    if (col < WORLD_COLS && isLetterId(IDS[row][col])) run.push([col, row]);
    else {
      pushRun(run, "H");
      run = [];
    }
  }
}
for (let col = 0; col < WORLD_COLS; col++) {
  let run = [];
  for (let row = 0; row <= WORLD_ROWS; row++) {
    if (row < WORLD_ROWS && isLetterId(IDS[row][col])) run.push([col, row]);
    else {
      pushRun(run, "V");
      run = [];
    }
  }
}
words.sort((a, b) => a.row - b.row || a.col - b.col || a.dir.localeCompare(b.dir));

console.log("\nwords");
console.log(`  ok    found ${words.length} runs of 3+ letters (${words.filter((w) => w.curated).length} curated)`);
const missing = [...CURATED].filter((t) => !words.some((w) => w.text === t));
check("curated words not found in map", missing.length, 0);

// --------------------------------------------------------------------------
// 6. Transpose: swap columns and rows of the whole map.
//
// Everything above is computed in the Java's own coordinate space so the
// EXPECT totals stay meaningful. This is the one deliberate deviation from
// the Java layout: the world is square (50x50), and (col,row) -> (row,col) is
// a graph automorphism of the grid, so it preserves every structural
// invariant already checked above (connectivity, gate coverage, the 269/34
// split, region membership) by construction -- it only relabels tiles, it
// never changes which ones are adjacent. `level` fields are untouched: the
// region boundary below is the transpose of `regionOf`, so membership comes
// out identical to the pre-transpose value for every word and gate.
//
// levels.ts (spawns, bounds, levelAt, PRINCESS_TILE, PRINCESS_DECOR,
// EXIT_DIRECTION) is hand-authored to match and must be updated in lockstep
// if this transform ever changes -- see the "Drift guard" comment in
// scripts/verify-gameplay.ts.
// --------------------------------------------------------------------------
const swap = ([c, r]) => [r, c];

const transposedGrid = [];
for (let i = 0; i < WORLD_COLS; i++) {
  let line = "";
  for (let j = 0; j < WORLD_ROWS; j++) line += grid[j][i];
  transposedGrid.push(line);
}

const transposedGates = gates.map(swap);
const transposedAccess = swap(access);

const transposedWords = words
  .map((w) => ({
    ...w,
    dir: w.dir === "H" ? "V" : "H",
    col: w.row,
    row: w.col,
    cells: w.cells.map(swap),
  }))
  .sort((a, b) => a.row - b.row || a.col - b.col || a.dir.localeCompare(b.dir));

const transposedLinks = LINKS.map((l) => ({
  from: l.from,
  to: l.to,
  door: swap(l.door),
  cells: l.cells.map(swap),
}));

// --------------------------------------------------------------------------
// 7. Emit.
// --------------------------------------------------------------------------
if (problems.length) {
  console.error(`\n${problems.length} assertion(s) failed. Nothing written.`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const banner = "// GENERATED by scripts/extract-data.mjs from ../JAVAPuzzGame. Do not edit by hand.\n";

writeFileSync(
  join(OUT, "terrain.ts"),
  `${banner}
/**
 * The map, one character per tile. Row 0 is the north edge.
 *
 *   .        floor -- walkable
 *   A-Z      a crossword letter -- walkable, drawn once uncovered
 *   #        stone wall
 *   ,        cave rock      (region 1)
 *   ^        scorched ash   (region 2)
 *   ;        grass          (region 3)
 *   *        crystal
 *   ~        lava
 *
 * Only '.' and letters can be walked on. To carve a new passage, change a
 * scenery character to '.'; to wall one off, do the reverse. Keep every row
 * exactly ${WORLD_COLS} characters long -- parseTerrain() throws otherwise.
 */
export const TERRAIN_ROWS: readonly string[] = [
${transposedGrid.map((line) => `  ${JSON.stringify(line)},`).join("\n")}
];
`,
);

writeFileSync(
  join(OUT, "objects.ts"),
  `${banner}
/** Tile coords of every gate hiding the crossword. */
export const GATES: readonly (readonly [number, number])[] = [
${transposedGates.map(([c, r]) => `  [${c},${r}],`).join("\n")}
];

/** The single "Access" pickup that unlocks gate clearing, on the S of STRING. */
export const ACCESS: readonly [number, number] = [${transposedAccess[0]}, ${transposedAccess[1]}];
`,
);

writeFileSync(
  join(OUT, "words.ts"),
  `${banner}
export type WordDir = "H" | "V";

export interface HiddenWord {
  text: string;
  dir: WordDir;
  col: number;
  row: number;
  cells: readonly (readonly [number, number])[];
  /** False for accidental cross-reads of two intersecting words. */
  curated: boolean;
  level: number;
}

export const WORDS: readonly HiddenWord[] = [
${transposedWords
  .map(
    (w) =>
      `  { text: ${JSON.stringify(w.text)}, dir: "${w.dir}", col: ${w.col}, row: ${w.row}, curated: ${w.curated}, level: ${w.level}, cells: [${w.cells.map(([c, r]) => `[${c},${r}]`).join(",")}] },`,
  )
  .join("\n")}
];
`,
);

writeFileSync(
  join(OUT, "links.ts"),
  `${banner}
/**
 * The doors sealing each carved passage between regions. A door opens once
 * every answerable word in \`fromLevel\` has been solved.
 */
export interface StageDoor {
  col: number;
  row: number;
  fromLevel: number;
  toLevel: number;
}

export const DOORS: readonly StageDoor[] = [
${transposedLinks.map((l) => `  { col: ${l.door[0]}, row: ${l.door[1]}, fromLevel: ${l.from}, toLevel: ${l.to} },`).join("\n")}
];

/** Every tile carved to join the regions, door tiles included. */
export const LINK_CELLS: readonly (readonly [number, number])[] = [
${transposedLinks.flatMap((l) => l.cells).map(([c, r]) => `  [${c},${r}],`).join("\n")}
];
`,
);

// map.ts was the raw tile-id grid; terrain.ts replaces it.
rmSync(join(OUT, "map.ts"), { force: true });

console.log(`\nWrote terrain.ts, objects.ts, words.ts, links.ts to src/game/data/\n`);
