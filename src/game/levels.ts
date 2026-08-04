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

/** Which way the passage out of a stage runs, for the "way has opened" notice. */
export const EXIT_DIRECTION: Record<number, string> = {
  1: "east",
  2: "south",
};

export const levelById = (id: number) => LEVELS.find((l) => l.id === id) ?? LEVELS[0];
