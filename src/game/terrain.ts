import { WORLD_COLS, WORLD_ROWS } from "./constants";
import { TERRAIN_ROWS } from "./data/terrain";

/**
 * What a tile is. Only `floor` and `letter` can be walked on -- everything else
 * blocks, which is the whole of the collision rule.
 *
 * To add a kind: give it a character in TERRAIN_CHARS, decide whether it goes in
 * WALKABLE, and add a painter for it in paint.ts. Nothing else needs to change.
 */
export type TileKind =
  | "floor"
  | "letter"
  | "wall"
  | "rock"
  | "ash"
  | "grass"
  | "crystal"
  | "lava"
  | "void";

export const TERRAIN_CHARS: Record<string, TileKind> = {
  ".": "floor",
  "#": "wall",
  ",": "rock",
  "^": "ash",
  ";": "grass",
  "*": "crystal",
  "~": "lava",
};

export const WALKABLE: ReadonlySet<TileKind> = new Set<TileKind>(["floor", "letter"]);

export interface Tile {
  kind: TileKind;
  /** "A"-"Z" for letter tiles, otherwise null. */
  letter: string | null;
}

const VOID: Tile = { kind: "void", letter: null };

function parseTerrain(rows: readonly string[]): Tile[][] {
  if (rows.length !== WORLD_ROWS) {
    throw new Error(`terrain has ${rows.length} rows, expected ${WORLD_ROWS}`);
  }
  return rows.map((line, row) => {
    if (line.length !== WORLD_COLS) {
      throw new Error(`terrain row ${row} has ${line.length} columns, expected ${WORLD_COLS}`);
    }
    return [...line].map((ch, col) => {
      if (ch >= "A" && ch <= "Z") return { kind: "letter" as const, letter: ch };
      const kind = TERRAIN_CHARS[ch];
      if (!kind) {
        throw new Error(`unknown terrain character ${JSON.stringify(ch)} at (${col}, ${row})`);
      }
      return { kind, letter: null };
    });
  });
}

export const TERRAIN: readonly (readonly Tile[])[] = parseTerrain(TERRAIN_ROWS);

export function tileAt(col: number, row: number): Tile {
  if (col < 0 || row < 0 || col >= WORLD_COLS || row >= WORLD_ROWS) return VOID;
  return TERRAIN[row][col];
}

/**
 * The single source of truth for movement. Anything outside the map counts as
 * blocked, which is also what keeps the player inside the world -- in the Java
 * stepping off the grid threw and killed the game thread.
 */
export function isWalkable(col: number, row: number): boolean {
  return WALKABLE.has(tileAt(col, row).kind);
}

/** Every walkable coordinate, for consumers that need to sweep the map. */
export function walkableList(): [number, number][] {
  const cells: [number, number][] = [];
  for (let row = 0; row < WORLD_ROWS; row++) {
    for (let col = 0; col < WORLD_COLS; col++) {
      if (isWalkable(col, row)) cells.push([col, row]);
    }
  }
  return cells;
}
