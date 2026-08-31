/**
 * The three "levels" are three regions of one continuous 50x50 map. There are
 * no walls between them -- you can simply walk from one to the next. Level
 * select is therefore just a teleport, not a scene change.
 */
export interface Level {
  id: 1 | 2 | 3;
  name: string;
  /** Tile coords the player is placed at when warping here. */
  spawn: readonly [number, number];
  bounds: { minCol: number; maxCol: number; minRow: number; maxRow: number };
}

export const LEVELS: readonly Level[] = [
  {
    id: 1,
    name: "The Crystal Vault",
    spawn: [2, 3],
    bounds: { minCol: 0, maxCol: 25, minRow: 0, maxRow: 24 },
  },
  {
    id: 2,
    name: "The Ember Wastes",
    spawn: [9, 26],
    bounds: { minCol: 0, maxCol: 25, minRow: 25, maxRow: 49 },
  },
  {
    id: 3,
    name: "The Overgrowth",
    spawn: [30, 12],
    bounds: { minCol: 26, maxCol: 49, minRow: 0, maxRow: 49 },
  },
];

/** Matches the region split used by scripts/extract-data.mjs (columns and rows transposed). */
export function levelAt(col: number, row: number): 1 | 2 | 3 {
  if (col >= 26) return 3;
  return row >= 25 ? 2 : 1;
}

/**
 * Where the princess stands: the centre of the grove carved off the end of
 * ATTRACTION, the word that closes the deepest corridor of The Overgrowth.
 *
 * The eight cells around her are walkable (carved as GROVE in the extract
 * script) so the warrior can walk off the last letter and stand with her. Her
 * own tile stays scenery, which is what stops him standing inside her, and she
 * is drawn by the renderer rather than being a GameObject -- so she leaves the
 * 303-object count that extract and verify assert untouched.
 */
export const PRINCESS_TILE: readonly [number, number] = [45, 38];

/**
 * Hand-placed scenery ringing the princess's grove.
 *
 * The scattered decor everywhere else is hash-driven, which is right for a
 * forest but wrong for the one spot the whole game is walking toward -- left to
 * the hash this clearing would come out as arbitrary as any other patch of
 * grass. Trees close the corners, roses line the approach.
 */
export const PRINCESS_DECOR: readonly (readonly [number, number, string])[] = [
  [43, 36, "tree"], [43, 37, "bloom"], [43, 38, "bloom"], [43, 39, "bloom"], [43, 40, "tree"],
  [44, 36, "bloom"], [44, 40, "bush"],
  [45, 40, "bloom"],
  [46, 36, "bloom"], [46, 40, "bush"],
  [47, 36, "tree"], [47, 37, "bloom"], [47, 38, "bloom"], [47, 39, "bloom"], [47, 40, "tree"],
];

/** Which way the passage out of a stage runs, for the "way has opened" notice. */
export const EXIT_DIRECTION: Record<number, string> = {
  1: "south",
  2: "east",
};

export const levelById = (id: number) => LEVELS.find((l) => l.id === id) ?? LEVELS[0];
