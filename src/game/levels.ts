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
    spawn: [3, 2],
    bounds: { minCol: 0, maxCol: 24, minRow: 0, maxRow: 25 },
  },
  {
    id: 2,
    name: "The Ember Wastes",
    spawn: [26, 9],
    bounds: { minCol: 25, maxCol: 49, minRow: 0, maxRow: 25 },
  },
  {
    id: 3,
    name: "The Overgrowth",
    spawn: [12, 30],
    bounds: { minCol: 0, maxCol: 49, minRow: 26, maxRow: 49 },
  },
];

/** Matches the region split used by scripts/extract-data.mjs. */
export function levelAt(col: number, row: number): 1 | 2 | 3 {
  if (row >= 26) return 3;
  return col >= 25 ? 2 : 1;
}

/**
 * Where the princess stands: the centre of the grove carved off the end of
 * ABTRACTION, the word that closes the deepest corridor of The Overgrowth.
 *
 * The eight cells around her are walkable (carved as GROVE in the extract
 * script) so the warrior can walk off the last letter and stand with her. Her
 * own tile stays scenery, which is what stops him standing inside her, and she
 * is drawn by the renderer rather than being a GameObject -- so she leaves the
 * 303-object count that extract and verify assert untouched.
 */
export const PRINCESS_TILE: readonly [number, number] = [38, 45];

/**
 * Hand-placed scenery ringing the princess's grove.
 *
 * The scattered decor everywhere else is hash-driven, which is right for a
 * forest but wrong for the one spot the whole game is walking toward -- left to
 * the hash this clearing would come out as arbitrary as any other patch of
 * grass. Trees close the corners, roses line the approach.
 */
export const PRINCESS_DECOR: readonly (readonly [number, number, string])[] = [
  [36, 43, "tree"], [37, 43, "bloom"], [38, 43, "bloom"], [39, 43, "bloom"], [40, 43, "tree"],
  [36, 44, "bloom"], [40, 44, "bush"],
  [40, 45, "bloom"],
  [36, 46, "bloom"], [40, 46, "bush"],
  [36, 47, "tree"], [37, 47, "bloom"], [38, 47, "bloom"], [39, 47, "bloom"], [40, 47, "tree"],
];

/** Which way the passage out of a stage runs, for the "way has opened" notice. */
export const EXIT_DIRECTION: Record<number, string> = {
  1: "east",
  2: "south",
};

export const levelById = (id: number) => LEVELS.find((l) => l.id === id) ?? LEVELS[0];
