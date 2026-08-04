import { TILE_SIZE } from "./constants";
import { ACCESS, GATES } from "./data/objects";
import { DOORS } from "./data/links";

export type ObjectKind = "gate" | "access" | "door";

export interface GameObject {
  kind: ObjectKind;
  col: number;
  row: number;
  worldX: number;
  worldY: number;
  /** Every object type blocks; what differs is the condition for clearing it. */
  solid: true;
  /** Doors only: the stage that must be finished, and the one beyond. */
  fromLevel?: number;
  toLevel?: number;
}

export const keyOf = (col: number, row: number) => `${col},${row}`;

/**
 * The Java keeps a 400-slot array with null holes and scans all of it every
 * frame, returning index 999 for "no hit". Since every object is exactly
 * tile-aligned and 48x48, a coord-keyed map gives the same answers in O(1).
 */
export function createObjects(): Map<string, GameObject> {
  const objects = new Map<string, GameObject>();
  const add = (obj: Omit<GameObject, "worldX" | "worldY" | "solid">) => {
    objects.set(keyOf(obj.col, obj.row), {
      ...obj,
      worldX: obj.col * TILE_SIZE,
      worldY: obj.row * TILE_SIZE,
      solid: true,
    });
  };
  for (const [col, row] of GATES) add({ kind: "gate", col, row });
  add({ kind: "access", col: ACCESS[0], row: ACCESS[1] });
  for (const door of DOORS) {
    add({ kind: "door", col: door.col, row: door.row, fromLevel: door.fromLevel, toLevel: door.toLevel });
  }
  return objects;
}
