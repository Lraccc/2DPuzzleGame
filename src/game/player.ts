import {
  CORNER_ASSIST,
  PLAYER_SPEED,
  SPRITE_FRAME_TICKS,
  TILE_SIZE,
  type Direction,
} from "./constants";
import {
  blockedByObjects,
  blockedByTerrain,
  checkObject,
  outsideWorld,
  step,
} from "./collision";
import type { GameObject } from "./objects";
import { keyOf } from "./objects";
import type { InputState } from "./input";

/**
 * Decides what happens when the player walks into an object.
 *
 * In the Java this was `Warrior.pickUpObject`, which consumed one of 9999
 * "access" charges granted by a pickup. That charge system is gone: whether a
 * gate may be cleared now depends on whether its word has been answered, which
 * only the engine knows. Return true to consume the object.
 */
export type TouchHandler = (obj: GameObject) => boolean;

export class Player {
  worldX = 0;
  worldY = 0;
  speed = PLAYER_SPEED;
  direction: Direction = "down";
  spriteCounter = 0;
  spriteNum: 1 | 2 = 1;
  moving = false;

  constructor(col: number, row: number) {
    this.placeAt(col, row);
  }

  placeAt(col: number, row: number) {
    this.worldX = col * TILE_SIZE;
    this.worldY = row * TILE_SIZE;
    this.direction = "down";
    this.spriteCounter = 0;
    this.spriteNum = 1;
    this.moving = false;
  }

  /**
   * One tick. Mirrors Warrior.update(): direction is resolved by a fixed
   * priority (up beats down beats left beats right, so no diagonals), collision
   * is tested against the proposed position, the object under the player is
   * resolved, and only then does the player actually move.
   *
   * `ghost` is the cheat. It drops terrain and object collision, leaving only
   * the map edge, so every tile is reachable on foot. `onTouch` still runs --
   * the engine wants gates consumed and letters uncovered as they are walked,
   * not left standing on a map you are strolling through.
   */
  update(
    input: InputState,
    objects: Map<string, GameObject>,
    onTouch: TouchHandler,
    ghost = false,
  ) {
    this.moving = input.up || input.down || input.left || input.right;
    if (!this.moving) return;

    if (input.up) this.direction = "up";
    else if (input.down) this.direction = "down";
    else if (input.left) this.direction = "left";
    else this.direction = "right";

    const next = step(this.worldX, this.worldY, this.direction, this.speed);
    const terrainBlocked = ghost
      ? outsideWorld(next.worldX, next.worldY)
      : blockedByTerrain(next.worldX, next.worldY);

    const hit = checkObject(this, objects);
    if (hit.target && onTouch(hit.target)) {
      objects.delete(keyOf(hit.target.col, hit.target.row));
    }
    const objectBlocked = hit.blocked && !ghost;

    if (!terrainBlocked && !objectBlocked) {
      this.worldX = next.worldX;
      this.worldY = next.worldY;
    } else if (terrainBlocked && !objectBlocked && !ghost) {
      // Only the terrain is in the way, which in a one-tile corridor usually
      // means the player is mid-tile on the other axis rather than genuinely
      // facing a wall. Ease them onto the grid instead of refusing the turn.
      this.assistCorner(objects);
    }

    // The walk cycle advances whenever a key is held, even when blocked.
    this.spriteCounter++;
    if (this.spriteCounter >= SPRITE_FRAME_TICKS) {
      this.spriteNum = this.spriteNum === 1 ? 2 : 1;
      this.spriteCounter = 0;
    }
  }

  /**
   * Cornering assist.
   *
   * The hitbox is 32px inside a 48px tile, so a perpendicular move only fits
   * when the other axis is within 8px of a tile boundary -- 5 of the 12
   * positions the player can occupy. Without this, turning out of a corridor
   * would fail most of the time and feel broken. Nudges at most one step per
   * tick, and only when doing so actually opens the move up.
   */
  private assistCorner(objects: Map<string, GameObject>) {
    const horizontal = this.direction === "left" || this.direction === "right";
    const pos = horizontal ? this.worldY : this.worldX;
    const aligned = Math.round(pos / TILE_SIZE) * TILE_SIZE;
    const delta = aligned - pos;
    if (delta === 0 || Math.abs(delta) > CORNER_ASSIST) return;

    // Would the move be legal once aligned? If not, this is a real wall.
    const from = horizontal
      ? { worldX: this.worldX, worldY: aligned }
      : { worldX: aligned, worldY: this.worldY };
    const target = step(from.worldX, from.worldY, this.direction, this.speed);
    if (blockedByTerrain(target.worldX, target.worldY)) return;

    const nudge = Math.sign(delta) * Math.min(this.speed, Math.abs(delta));
    const nx = horizontal ? this.worldX : this.worldX + nudge;
    const ny = horizontal ? this.worldY + nudge : this.worldY;
    if (blockedByTerrain(nx, ny) || blockedByObjects(nx, ny, objects)) return;

    this.worldX = nx;
    this.worldY = ny;
  }
}
