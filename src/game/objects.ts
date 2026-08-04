import { TILE_SIZE } from "./constants";
import { ACCESS, GATES } from "./data/objects";

export type ObjectKind = "gate" | "access";

export interface GameObject {
  kind: ObjectKind;
  col: number;
  row: number;
  worldX: number;
  worldY: number;
  /** Both object types are solid in the Java (Obj_Gate and Obj_EmptyTile). */
  solid: true;
}

export const keyOf = (col: number, row: number) => `${col},${row}`;

/**
 * The Java keeps a 400-slot array with null holes and scans all of it every
 * frame, returning index 999 for "no hit". Since every object is exactly
 * tile-aligned and 48x48, a coord-keyed map gives the same answers in O(1).
 */
export function createObjects(): Map<string, GameObject> {
  const objects = new Map<string, GameObject>();
  const add = (kind: ObjectKind, col: number, row: number) => {
    objects.set(keyOf(col, row), {
      kind,
      col,
      row,
      worldX: col * TILE_SIZE,
      worldY: row * TILE_SIZE,
      solid: true,
    });
  };
  for (const [col, row] of GATES) add("gate", col, row);
  add("access", ACCESS[0], ACCESS[1]);
  return objects;
}
