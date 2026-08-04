/**
 * One-off generator: reads the original Java project and emits the TypeScript
 * data modules the game runs on. Run it once, commit the output.
 *
 *   node scripts/extract-data.mjs
 *
 * The Java source is the only authority for this data. `AssetSetter.setObject()`
 * is 1200 lines of hand-written `gp.obj[i] = new Obj_Gate(); ... worldX = N *
 * tileSize;` and transcribing 310 entries by hand would be unverifiable, so we
 * parse it instead and assert the totals below. If an assertion fails, the parse
 * is wrong -- fix it before touching anything else.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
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

// --------------------------------------------------------------------------
// 1. Map. Java stores it col-major as mapTileNum[col][row]; we emit row-major
//    MAP[row][col] because that matches how the file itself reads.
// --------------------------------------------------------------------------
const mapText = readFileSync(join(JAVA, "res", "maps", "map01.txt"), "utf8");
const MAP = mapText
  .trim()
  .split(/\r?\n/)
  .map((line) => line.trim().split(/\s+/).map(Number));

console.log("\nmap01.txt");
check("rows", MAP.length, WORLD_ROWS);
check("cols (every row)", MAP.every((r) => r.length === WORLD_COLS) ? WORLD_COLS : -1, WORLD_COLS);

const isLetterId = (id) => id >= LETTER_MIN && id <= LETTER_MAX;
const letterCells = new Set();
for (let row = 0; row < WORLD_ROWS; row++) {
  for (let col = 0; col < WORLD_COLS; col++) {
    if (isLetterId(MAP[row][col])) letterCells.add(`${col},${row}`);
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

// The Java assigns 310 of 400 slots; indices 281, 282 and 288 are never set.
// Dedupe: 7 coordinates are written twice, which in the original forces two
// touches to clear one square because checkObject() returns the LAST hit.
const seen = new Set();
const gates = [];
let access = null;
let duplicates = 0;
for (const p of parsed) {
  const key = `${p.col},${p.row}`;
  if (seen.has(key)) {
    duplicates++;
    continue;
  }
  seen.add(key);
  if (p.cls === "Obj_EmptyTile") access = [p.col, p.row];
  else gates.push([p.col, p.row]);
}

check("unique object coords", seen.size, EXPECT.objectCoords);
check("gates after dedupe", gates.length, EXPECT.gatesAfterDedupe);
check("duplicate coords dropped", duplicates, EXPECT.duplicates);
console.log(`  ok    access pickup at (${access?.join(", ")})`);

// Every letter must start the game hidden -- that is the whole premise.
const uncovered = [...letterCells].filter((k) => !seen.has(k));
check("letters left uncovered", uncovered.length, EXPECT.uncoveredLetters);

// --------------------------------------------------------------------------
// 3. Levels. The three "levels" are three regions of one continuous 50x50 map.
// --------------------------------------------------------------------------
const regionOf = (col, row) => (row >= 26 ? 3 : col >= 25 ? 2 : 1);
const regionCounts = { 1: 0, 2: 0, 3: 0 };
for (const key of seen) {
  const [col, row] = key.split(",").map(Number);
  regionCounts[regionOf(col, row)]++;
}
console.log("\nregions");
for (const level of [1, 2, 3]) check(`level ${level} objects`, regionCounts[level], EXPECT.regionCounts[level]);

// --------------------------------------------------------------------------
// 4. Words: runs of >= 3 letter tiles, horizontal and vertical.
// --------------------------------------------------------------------------
const letterOf = (id) => String.fromCharCode(65 + id - LETTER_MIN);

// Words the map was authored to contain. Everything else the scan turns up is
// either an accidental cross-read of two intersecting words or, in two cases,
// a typo baked into the original art (IDHERITANCE, ABTRACTION) -- both kept.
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
  const text = run.map(([c, r]) => letterOf(MAP[r][c])).join("");
  const [col, row] = run[0];
  words.push({
    text,
    dir,
    col,
    row,
    cells: run,
    curated: CURATED.has(text),
    level: regionOf(col, row),
  });
};

for (let row = 0; row < WORLD_ROWS; row++) {
  let run = [];
  for (let col = 0; col <= WORLD_COLS; col++) {
    if (col < WORLD_COLS && isLetterId(MAP[row][col])) run.push([col, row]);
    else {
      pushRun(run, "H");
      run = [];
    }
  }
}
for (let col = 0; col < WORLD_COLS; col++) {
  let run = [];
  for (let row = 0; row <= WORLD_ROWS; row++) {
    if (row < WORLD_ROWS && isLetterId(MAP[row][col])) run.push([col, row]);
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
if (missing.length) console.log(`        missing: ${missing.join(", ")}`);

// --------------------------------------------------------------------------
// 5. Emit.
// --------------------------------------------------------------------------
if (problems.length) {
  console.error(`\n${problems.length} assertion(s) failed. Nothing written.`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const banner = "// GENERATED by scripts/extract-data.mjs from ../JAVAPuzzGame. Do not edit by hand.\n";

writeFileSync(
  join(OUT, "map.ts"),
  `${banner}
/** Tile ids by [row][col]. 10-34 terrain, 35-60 letters A-Z. */
export const MAP: readonly (readonly number[])[] = [
${MAP.map((r) => `  [${r.join(",")}],`).join("\n")}
];
`,
);

writeFileSync(
  join(OUT, "objects.ts"),
  `${banner}
/** Tile coords of every gate hiding the crossword. */
export const GATES: readonly (readonly [number, number])[] = [
${gates.map(([c, r]) => `  [${c},${r}],`).join("\n")}
];

/** The single "Access" pickup that unlocks gate clearing, on the S of STRING. */
export const ACCESS: readonly [number, number] = [${access[0]}, ${access[1]}];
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
${words
  .map(
    (w) =>
      `  { text: ${JSON.stringify(w.text)}, dir: "${w.dir}", col: ${w.col}, row: ${w.row}, curated: ${w.curated}, level: ${w.level}, cells: [${w.cells.map(([c, r]) => `[${c},${r}]`).join(",")}] },`,
  )
  .join("\n")}
];
`,
);

console.log(`\nWrote map.ts, objects.ts, words.ts to src/game/data/\n`);
