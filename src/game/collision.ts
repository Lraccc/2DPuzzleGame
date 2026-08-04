import { HITBOX, PLAYER_SPEED, TILE_SIZE, WORLD_COLS, WORLD_ROWS, type Direction } from "./constants";
import { MAP } from "./data/map";
import { SOLID_TILE_IDS } from "./tiles";
import { keyOf, type GameObject } from "./objects";

export interface Collider {
  worldX: number;
  worldY: number;
  speed: number;
  direction: Direction;
}

/** The hitbox in world space, offset by one step in `direction`. */
function proposedBox(c: Collider) {
  let x = c.worldX + HITBOX.x;
  let y = c.worldY + HITBOX.y;
  switch (c.direction) {
    case "up":
      y -= c.speed;
      break;
    case "down":
      y += c.speed;
      break;
    // FIX (CollisionChecker.java:94, :105): the Java nudges solidArea.y for the
    // left and right cases, so horizontal object collision tested the wrong
    // axis entirely and gates could be walked through sideways.
    case "left":
      x -= c.speed;
      break;
    case "right":
      x += c.speed;
      break;
  }
  return { x, y, w: HITBOX.w, h: HITBOX.h };
}

/**
 * Tile collision.
 *
 * Two fixes over CollisionChecker.checkTile:
 *  - line 18 computed playerRightCol from playerLeftWorldX, so the right edge
 *    of the hitbox was never tested;
 *  - there was no world-bounds check, so stepping off the 50x50 map indexed
 *    mapTileNum out of range and the exception killed the game thread outright
 *    (GamePanel.run only catches InterruptedException).
 *
 * Note this currently never blocks, because SOLID_TILE_IDS is empty -- see the
 * comment there. The bounds clamp does still apply.
 */
export function checkTile(c: Collider): boolean {
  const box = proposedBox(c);
  const leftCol = Math.floor(box.x / TILE_SIZE);
  const rightCol = Math.floor((box.x + box.w - 1) / TILE_SIZE);
  const topRow = Math.floor(box.y / TILE_SIZE);
  const bottomRow = Math.floor((box.y + box.h - 1) / TILE_SIZE);

  if (leftCol < 0 || rightCol >= WORLD_COLS || topRow < 0 || bottomRow >= WORLD_ROWS) {
    return true; // walk into the edge of the world and simply stop
  }

  for (let row = topRow; row <= bottomRow; row++) {
    for (let col = leftCol; col <= rightCol; col++) {
      if (SOLID_TILE_IDS.has(MAP[row][col])) return true;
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
  const box = proposedBox(c);
  const leftCol = Math.floor(box.x / TILE_SIZE);
  const rightCol = Math.floor((box.x + box.w - 1) / TILE_SIZE);
  const topRow = Math.floor(box.y / TILE_SIZE);
  const bottomRow = Math.floor((box.y + box.h - 1) / TILE_SIZE);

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

export const DEFAULT_SPEED = PLAYER_SPEED;
