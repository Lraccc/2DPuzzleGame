import { HITBOX, TILE_SIZE, WORLD_COLS, WORLD_ROWS, type Direction } from "./constants";
import { isWalkable } from "./terrain";
import { keyOf, type GameObject } from "./objects";

export interface Collider {
  worldX: number;
  worldY: number;
  speed: number;
  direction: Direction;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The hitbox in world space at an arbitrary position. */
export const boxAt = (worldX: number, worldY: number): Box => ({
  x: worldX + HITBOX.x,
  y: worldY + HITBOX.y,
  w: HITBOX.w,
  h: HITBOX.h,
});

export function step(worldX: number, worldY: number, direction: Direction, speed: number) {
  switch (direction) {
    case "up":
      return { worldX, worldY: worldY - speed };
    case "down":
      return { worldX, worldY: worldY + speed };
    // FIX (CollisionChecker.java:94, :105): the Java nudges solidArea.y for the
    // left and right cases, so horizontal object collision tested the wrong
    // axis entirely and gates could be walked through sideways.
    case "left":
      return { worldX: worldX - speed, worldY };
    case "right":
      return { worldX: worldX + speed, worldY };
  }
}

/** The tile range a box overlaps. Edge-exclusive, matching Rectangle.intersects. */
export function cellsOf(box: Box) {
  return {
    leftCol: Math.floor(box.x / TILE_SIZE),
    rightCol: Math.floor((box.x + box.w - 1) / TILE_SIZE),
    topRow: Math.floor(box.y / TILE_SIZE),
    bottomRow: Math.floor((box.y + box.h - 1) / TILE_SIZE),
  };
}

/**
 * Terrain collision. Reads `isWalkable` from the terrain grid, so the player
 * can only stand on floor and letter tiles -- walls, rock, ash, grass, crystal
 * and lava all block, as does anything off the edge of the map.
 *
 * Two fixes over CollisionChecker.checkTile:
 *  - line 18 computed playerRightCol from playerLeftWorldX, so the right edge
 *    of the hitbox was never tested;
 *  - there was no world-bounds check, so stepping off the 50x50 map indexed
 *    mapTileNum out of range and the exception killed the game thread outright
 *    (GamePanel.run only catches InterruptedException). `isWalkable` reports
 *    out-of-bounds as blocked, which handles it.
 */
export function blockedByTerrain(worldX: number, worldY: number): boolean {
  const { leftCol, rightCol, topRow, bottomRow } = cellsOf(boxAt(worldX, worldY));
  for (let row = topRow; row <= bottomRow; row++) {
    for (let col = leftCol; col <= rightCol; col++) {
      if (!isWalkable(col, row)) return true;
    }
  }
  return false;
}

/**
 * The map edge, and nothing else.
 *
 * `blockedByTerrain` already covers this for normal play. The cheat walks
 * through terrain and still needs a wall here: off the grid there is no tile to
 * draw, no camera clamp, and no way back onto the corridor.
 *
 * Measured on the sprite, not the hitbox. The hitbox is inset 8px, so testing
 * it would let the warrior stand half off the north edge on a tile row of -1.
 */
export function outsideWorld(worldX: number, worldY: number): boolean {
  return (
    worldX < 0 ||
    worldY < 0 ||
    worldX + TILE_SIZE > WORLD_COLS * TILE_SIZE ||
    worldY + TILE_SIZE > WORLD_ROWS * TILE_SIZE
  );
}

export function checkTile(c: Collider): boolean {
  const next = step(c.worldX, c.worldY, c.direction, c.speed);
  return blockedByTerrain(next.worldX, next.worldY);
}

/** Whether a solid object overlaps the hitbox at this position. */
export function blockedByObjects(
  worldX: number,
  worldY: number,
  objects: Map<string, GameObject>,
): boolean {
  const { leftCol, rightCol, topRow, bottomRow } = cellsOf(boxAt(worldX, worldY));
  for (let row = topRow; row <= bottomRow; row++) {
    for (let col = leftCol; col <= rightCol; col++) {
      if (objects.get(keyOf(col, row))?.solid) return true;
    }
  }
  return false;
}

export interface ObjectHit {
  blocked: boolean;
  /** The object to interact with this tick, or null. */
  target: GameObject | null;
}

/**
 * Object collision.
 *
 * The Java scans all 400 slots without breaking and returns the LAST
 * intersecting index, which combined with the 7 duplicated coordinates in
 * AssetSetter meant those squares needed two touches. Coordinates are deduped
 * at generation time and this returns the first hit, so one touch always
 * clears one square.
 *
 * Only one object is resolved per tick, matching the original: pickUpObject is
 * called once with a single index even when the hitbox straddles two tiles.
 */
export function checkObject(c: Collider, objects: Map<string, GameObject>): ObjectHit {
  const next = step(c.worldX, c.worldY, c.direction, c.speed);
  const { leftCol, rightCol, topRow, bottomRow } = cellsOf(boxAt(next.worldX, next.worldY));

  let blocked = false;
  let target: GameObject | null = null;

  for (let row = topRow; row <= bottomRow; row++) {
    for (let col = leftCol; col <= rightCol; col++) {
      const obj = objects.get(keyOf(col, row));
      if (!obj) continue;
      if (obj.solid) blocked = true;
      target ??= obj;
    }
  }
  return { blocked, target };
}
