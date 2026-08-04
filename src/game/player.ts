import {
  PLAYER_SPEED,
  SPRITE_FRAME_TICKS,
  TILE_SIZE,
  type Direction,
} from "./constants";
import { checkObject, checkTile } from "./collision";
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
   */
  update(input: InputState, objects: Map<string, GameObject>, onTouch: TouchHandler) {
    this.moving = input.up || input.down || input.left || input.right;
    if (!this.moving) return;

    if (input.up) this.direction = "up";
    else if (input.down) this.direction = "down";
    else if (input.left) this.direction = "left";
    else this.direction = "right";

    let blocked = checkTile(this);
    const hit = checkObject(this, objects);
    if (hit.blocked) blocked = true;
    if (hit.target && onTouch(hit.target)) {
      objects.delete(keyOf(hit.target.col, hit.target.row));
    }

    if (!blocked) {
      switch (this.direction) {
        case "up":
          this.worldY -= this.speed;
          break;
        case "down":
          this.worldY += this.speed;
          break;
        case "left":
          this.worldX -= this.speed;
          break;
        case "right":
          this.worldX += this.speed;
          break;
      }
    }

    // The walk cycle advances whenever a key is held, even when blocked.
    this.spriteCounter++;
    if (this.spriteCounter >= SPRITE_FRAME_TICKS) {
      this.spriteNum = this.spriteNum === 1 ? 2 : 1;
      this.spriteCounter = 0;
    }
  }
}
